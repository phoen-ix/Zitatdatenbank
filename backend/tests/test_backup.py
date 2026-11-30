"""Backups and restores. The round trips run the real `mariadb-dump` and `mariadb`: they need the
client tools (the api image has them; CI installs them). Without them those tests are skipped, never in CI."""

import io
import json
import os
import shutil
import subprocess
import tarfile

import pytest
from sqlalchemy import delete, func, select, text

import backup_service
import cli
import settings
from backup_service import BackupError
from db import recount
from models import AdminUser, Author, BackupLog, Quote, Tag, get_setting, quote_tags, set_setting

HAVE_CLIENT = bool(shutil.which("mariadb-dump") and shutil.which("mariadb"))
assert HAVE_CLIENT or not os.environ.get("CI"), "CI must run the backup round trips: install mariadb-client"
needs_client = pytest.mark.skipif(not HAVE_CLIENT, reason="mariadb-dump/mariadb are not installed here")
OLD = "zitate_backup_2026_06_15_08-00-00.tar.gz"


@pytest.fixture
def backups(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "BACKUP_DIR", str(tmp_path))
    return tmp_path


@pytest.fixture
def admin(client, session):
    cli.create_admin(session, "admin", "secret")
    token = client.post("/api/v1/auth/login", json={"username": "admin", "password": "secret"}).json()["token"]
    client.headers["Authorization"] = f"Bearer {token}"
    return client


def snapshot(session):
    session.expire_all()
    return (
        session.execute(
            select(Quote.id, Quote.text, Quote.author_id, Quote.language, Quote.source, Quote.text_hash).order_by(
                Quote.id
            )
        ).all(),
        session.execute(select(Author.id, Author.name, Author.quote_count).order_by(Author.id)).all(),
        session.execute(select(Tag.id, Tag.name, Tag.quote_count).order_by(Tag.id)).all(),
        sorted(session.execute(select(quote_tags)).all()),
    )


def archive(path, files: dict[str, bytes], links: dict[str, str] | None = None):
    with tarfile.open(path, "w:gz") as tar:
        for name, content in files.items():
            info = tarfile.TarInfo(name)
            info.size = len(content)
            tar.addfile(info, io.BytesIO(content))
        for name, target in (links or {}).items():
            info = tarfile.TarInfo(name)
            info.type, info.linkname = tarfile.SYMTYPE, target
            tar.addfile(info)


def revision(session):
    return session.scalar(text("SELECT version_num FROM alembic_version"))


@needs_client
def test_a_backup_brings_the_quotes_back_and_leaves_settings_and_admins_alone(session, backups, make_quote):
    make_quote(
        text='Zeile eins//Zeile "zwei" — über allen Gipfeln; it\'s 100% \\ fine',
        author="Jöhn O'Neil",
        tags=["a, b", "ß"],
    )
    kept = make_quote(text="Stays as it was.", author="Seneca", tags=["stoic"], language="de", source="Zitatdatenbank")
    make_quote(text="No author.", author="")
    set_setting(session, "cleanup_version", "17")
    session.commit()
    before = snapshot(session)

    filename = backup_service.run_backup(session)
    assert backup_service.FILENAME.match(filename) and (backups / filename).stat().st_size > 500
    with tarfile.open(backups / filename) as tar:
        assert sorted(tar.getnames()) == ["dump.sql", "meta.json"]
        assert json.load(tar.extractfile("meta.json")) == {"revision": revision(session), "cleanup_version": 17}
        dump = tar.extractfile("dump.sql").read().decode()
    for table in ("author", "quote", "tag", "quote_tags"):
        assert f"CREATE TABLE `{table}`" in dump
    for table in ("admin_user", "setting", "backup_log", "alembic_version"):
        assert f"`{table}`" not in dump

    # Afterwards: the quotes change, and so do a setting and the admins.
    session.execute(delete(Quote).where(Quote.id == kept.id))
    make_quote(text="Added after the backup.", author="Newcomer", tags=["new"])
    session.execute(text("UPDATE tag SET name = 'renamed' WHERE name = 'stoic'"))
    recount(session)
    set_setting(session, "site_name", "Changed after the backup")
    set_setting(session, "cleanup_version", "3")
    cli.create_admin(session, "later-admin", "secret")
    assert snapshot(session) != before

    backup_service.restore_backup(session, filename)

    assert snapshot(session) == before  # ids, texts, authors, tags, links, counts, and the text hashes
    assert get_setting(session, "site_name") == "Changed after the backup"
    assert session.scalar(select(func.count(AdminUser.id))) == 1
    assert get_setting(session, "cleanup_version") == "17"  # the backup's: an older one is cleaned at the next start
    assert revision(session) == "0001"
    log = [(e.level, e.message) for e in backup_service.recent_log(session)]
    assert log[:2] == [("SUCCESS", f"Restored from: {filename}"), ("SUCCESS", f"Backup created: {filename}")]

    make_quote(
        text="The tables work after a restore.", tags=["stoic"]
    )  # inserts, the generated hash, the full-text index
    assert session.scalar(select(func.count()).where(Quote.text.match("restore"))) == 1


@needs_client
def test_two_backups_in_one_second_are_two_files(session, backups, make_quote, monkeypatch):
    make_quote()

    class Frozen(backup_service.datetime):
        @classmethod
        def now(cls):
            return cls(2026, 6, 15, 8, 0, 0)

    monkeypatch.setattr(backup_service, "datetime", Frozen)
    names = [backup_service.run_backup(session) for _ in range(3)]
    assert names == [OLD, OLD.replace(".tar.gz", "_2.tar.gz"), OLD.replace(".tar.gz", "_3.tar.gz")]
    assert [b["filename"] for b in backup_service.list_backups()] == sorted(names, reverse=True)


@needs_client
def test_the_admin_creates_downloads_restores_and_deletes_a_backup(admin, session, backups, make_quote):
    quote_id = make_quote(text="In the backup.").id
    created = admin.post("/api/v1/admin/backups")
    assert created.status_code == 201
    filename = created.json()["filename"]

    listed = admin.get("/api/v1/admin/backups").json()
    assert [b["filename"] for b in listed["backups"]] == [filename]
    assert listed["backups"][0].keys() == {"filename", "size", "modified"} and listed["backups"][0]["size"] > 0
    assert (listed["log"][0]["level"], listed["log"][0]["message"]) == ("SUCCESS", f"Backup created: {filename}")

    download = admin.get(f"/api/v1/admin/backups/{filename}")
    assert download.content == (backups / filename).read_bytes()
    assert download.headers["content-disposition"] == f'attachment; filename="{filename}"'

    admin.delete(f"/api/v1/admin/quotes/{quote_id}")
    assert admin.get("/api/v1/site").json()["totals"]["quotes"] == 0
    assert admin.post(f"/api/v1/admin/backups/{filename}/restore").status_code == 204
    assert admin.get("/api/v1/site").json()["totals"]["quotes"] == 1  # at once: no stale count
    assert admin.get(f"/api/v1/quotes/{quote_id}").json()["text"] == "In the backup."

    assert admin.delete(f"/api/v1/admin/backups/{filename}").status_code == 204
    assert not (backups / filename).exists()
    assert admin.delete(f"/api/v1/admin/backups/{filename}").json() == {"error": "backup_not_found"}
    assert admin.post(f"/api/v1/admin/backups/{filename}/restore").status_code == 404


def test_a_failed_dump_is_logged_and_leaves_no_file(admin, session, backups, monkeypatch):
    failed = subprocess.CompletedProcess("mariadb-dump", 2, stderr=b"Access denied for user")
    monkeypatch.setattr(backup_service, "_client", lambda program, *args, **io: failed)
    response = admin.post("/api/v1/admin/backups")
    assert (response.status_code, response.json()) == (500, {"error": "backup_failed", "detail": ""})
    assert list(backups.iterdir()) == []
    entry = backup_service.recent_log(session)[0]
    assert (entry.level, entry.message) == ("ERROR", "mariadb-dump failed: Access denied for user")


def test_a_backup_folder_that_cannot_be_written_is_said_so(admin, session, backups, monkeypatch):
    done = subprocess.CompletedProcess("mariadb-dump", 0, stderr=b"")
    monkeypatch.setattr(backup_service, "_client", lambda program, *args, **io: done)

    def refuse(path, mode):  # what a read-only folder answers (root, who runs this in the image, may write anywhere)
        raise PermissionError(13, "Permission denied", str(path))

    monkeypatch.setattr(backup_service.tarfile, "open", refuse)
    response = admin.post("/api/v1/admin/backups")
    assert response.status_code == 500 and response.json()["error"] == "backup_failed"
    assert "Permission denied" in response.json()["detail"]
    entry = backup_service.recent_log(session)[0]
    assert entry.level == "ERROR" and "Permission denied" in entry.message
    assert list(backups.iterdir()) == []


@pytest.mark.parametrize(
    ("files", "links", "detail"),
    [
        (None, None, "not a gzip file"),
        ({"notes.txt": b"x"}, None, "no dump.sql in the backup"),
        ({"meta.json": b'{"revision": "0001"}'}, {"dump.sql": "/etc/passwd"}, "no dump.sql in the backup"),  # a link
        (
            {"../dump.sql": b"DROP TABLE quote;", "sub/dump.sql": b"DROP TABLE quote;"},
            None,
            "no dump.sql in the backup",
        ),
        ({"dump.sql": b"DROP TABLE quote;"}, None, "the backup was made by another version of the app"),  # no meta
        (
            {"dump.sql": b"DROP TABLE quote;", "meta.json": b'{"revision": "0000"}'},
            None,
            "the backup was made by another version of the app",
        ),
        ({"dump.sql": b"DROP TABLE quote;", "meta.json": b"not json"}, None, "Expecting value"),
    ],
)
def test_what_cannot_be_restored_is_refused_before_anything_changes(
    admin, session, backups, make_quote, files, links, detail
):
    quote = make_quote(text="Still here.")
    if files is None:
        (backups / OLD).write_bytes(b"not a tarball")
    else:
        archive(backups / OLD, files, links)

    response = admin.post(f"/api/v1/admin/backups/{OLD}/restore")
    assert response.status_code == 422 and response.json()["error"] == "restore_failed"
    assert detail in response.json()["detail"]
    session.expire_all()
    assert session.get(Quote, quote.id).text == "Still here."
    assert backup_service.recent_log(session)[0].level == "ERROR"
    assert not backup_service.restoring.is_set() and backup_service.job.acquire(blocking=False)
    backup_service.job.release()


@pytest.mark.parametrize(
    "name",
    [
        "zitate_backup_.tar.gz.sh",
        "zitate_backup_2026.tar",
        "backup.tar.gz",
        "..%2F..%2Fetc%2Fpasswd",
        "zitate_backup_2026;rm.tar.gz",
        "zitate_backup_2026_06_15_08-00-01.tar.gz",  # a fine name, no such file
    ],
)
def test_only_backup_files_by_their_own_names_are_served_restored_or_deleted(admin, session, backups, name):
    (backups / "secret.txt").write_text("not a backup")
    (backups / OLD).write_bytes(b"x")
    for response in (
        admin.get(f"/api/v1/admin/backups/{name}"),
        admin.post(f"/api/v1/admin/backups/{name}/restore"),
        admin.delete(f"/api/v1/admin/backups/{name}"),
    ):
        assert response.status_code == 404, (name, response.request.method)
    assert sorted(p.name for p in backups.iterdir()) == ["secret.txt", OLD]
    assert [b["filename"] for b in admin.get("/api/v1/admin/backups").json()["backups"]] == [OLD]
    with pytest.raises(BackupError, match="backup_not_found"):
        backup_service.restore_backup(session, "../secret.txt")


def test_backups_are_listed_newest_first_and_a_missing_folder_is_no_backups(session, backups, monkeypatch):
    for name in ("zitate_backup_2026_01_01_00-00-00.tar.gz", "zitate_backup_2026_03_01_00-00-00.tar.gz", "other.txt"):
        (backups / name).write_bytes(b"x")
    assert [b["filename"] for b in backup_service.list_backups()] == [
        "zitate_backup_2026_03_01_00-00-00.tar.gz",
        "zitate_backup_2026_01_01_00-00-00.tar.gz",
    ]
    monkeypatch.setattr(settings, "BACKUP_DIR", str(backups / "missing"))
    assert backup_service.list_backups() == []


def test_the_log_keeps_its_last_500_entries(session):
    for n in range(backup_service.LOG_ROWS + 5):
        backup_service.log(session, "INFO", f"entry {n}")
    assert session.scalar(select(func.count(BackupLog.id))) == backup_service.LOG_ROWS
    assert [e.message for e in backup_service.recent_log(session, 2)] == ["entry 504", "entry 503"]
    backup_service.log(session, "ERROR", "x" * 900)
    assert len(backup_service.recent_log(session, 1)[0].message) == 500
