"""Backups: the quote data (authors, quotes, tags and their links) as a dump in a tar.gz under BACKUP_DIR.
Settings, admins and the log are not part of one: a restore changes the quotes, not who may sign in."""

from __future__ import annotations

import itertools
import json
import logging
import os
import re
import subprocess
import tarfile
import tempfile
import threading
from datetime import datetime
from pathlib import Path

from sqlalchemy import delete, select, text
from sqlalchemy.orm import Session

import settings
from cleanup_service import CLEANUP_VERSION
from db import engine, invalidate_cache, restoring
from models import BackupLog, get_setting, set_setting

logger = logging.getLogger(__name__)

TABLES = ["author", "quote", "tag", "quote_tags"]
FILENAME = re.compile(r"^zitate_backup_[\d_-]+\.tar\.gz$")
LOG_ROWS = 500

job = threading.Lock()  # one backup, restore or import at a time


class BackupError(Exception):
    """Its message is an error key the admin page translates, optionally with a detail after a colon."""


def _client(program: str, *args: str, **io) -> subprocess.CompletedProcess:
    url = engine.url
    command = [program, "-h", url.host or "localhost", "-P", str(url.port or 3306), f"-u{url.username}", *args]
    # The password via MYSQL_PWD, not -p: argv is readable by every process on the host.
    env = {**os.environ, "MYSQL_PWD": url.password or ""}
    return subprocess.run(command, stderr=subprocess.PIPE, timeout=600, env=env, **io)


def log(session: Session, level: str, message: str) -> None:
    entry = BackupLog(level=level, message=message[:500])
    session.add(entry)
    session.flush()
    session.execute(delete(BackupLog).where(BackupLog.id <= entry.id - LOG_ROWS))
    session.commit()


def path_of(filename: str) -> Path | None:
    """The backup file of that name, if the name is one of ours and the file exists. The path comes from the
    directory's own listing: the name a request sent is only compared, never joined onto a path."""
    directory = Path(settings.BACKUP_DIR)
    if not FILENAME.match(filename) or not directory.is_dir():
        return None
    return next((p for p in directory.iterdir() if p.name == filename and p.is_file()), None)


def list_backups() -> list[dict]:
    """Newest first."""
    directory = Path(settings.BACKUP_DIR)
    files = (
        sorted((p for p in directory.iterdir() if FILENAME.match(p.name)), reverse=True) if directory.is_dir() else []
    )
    return [
        {
            "filename": p.name,
            "size": p.stat().st_size,
            "modified": datetime.fromtimestamp(p.stat().st_mtime).isoformat(),
        }
        for p in files
    ]


def run_backup(session: Session) -> str:
    """Write a new backup; returns its file name."""
    os.makedirs(settings.BACKUP_DIR, exist_ok=True)
    stamp = datetime.now().strftime("%Y_%m_%d_%H-%M-%S")
    meta = {
        "revision": session.scalar(text("SELECT version_num FROM alembic_version")),
        "cleanup_version": int(get_setting(session, "cleanup_version", "0")),
    }
    with tempfile.TemporaryDirectory() as tmp:
        dump, meta_file = Path(tmp, "dump.sql"), Path(tmp, "meta.json")
        with dump.open("wb") as out:
            result = _client(
                "mariadb-dump", "--single-transaction", "--add-drop-table", engine.url.database, *TABLES, stdout=out
            )
        if result.returncode != 0:
            log(session, "ERROR", f"mariadb-dump failed: {result.stderr.decode(errors='replace')[:300]}")
            raise BackupError("backup_failed")
        meta_file.write_text(json.dumps(meta))
        # A second backup in the same second is _2, _3, ...: never written over another one.
        for n in itertools.count(1):
            filename = f"zitate_backup_{stamp}{f'_{n}' if n > 1 else ''}.tar.gz"
            try:
                with tarfile.open(Path(settings.BACKUP_DIR, filename), "x:gz") as tar:
                    tar.add(dump, arcname="dump.sql")
                    tar.add(meta_file, arcname="meta.json")
                break
            except FileExistsError:
                continue
            except OSError as error:  # the folder cannot be written: say so, to the log and to the admin
                log(session, "ERROR", f"Backup failed: {error}")
                raise BackupError(f"backup_failed: {error}") from error
    log(session, "SUCCESS", f"Backup created: {filename}")
    return filename


def restore_backup(session: Session, filename: str) -> None:
    """Replace the quote data with the backup's. Only `dump.sql` and `meta.json` are read from the
    archive, and only as plain files: a link or a path elsewhere in it is ignored."""
    path = path_of(filename)
    if path is None:
        raise BackupError("backup_not_found")
    try:
        with tempfile.TemporaryDirectory() as tmp, tarfile.open(path, "r:gz") as tar:
            members = {m.name: m for m in tar.getmembers() if m.isfile() and m.name in ("dump.sql", "meta.json")}
            if "dump.sql" not in members:
                raise BackupError("restore_failed: no dump.sql in the backup")
            meta = json.load(tar.extractfile(members["meta.json"])) if "meta.json" in members else {}
            # A dump holds its tables as they were: it fits only the schema it was made with.
            if meta.get("revision") != session.scalar(text("SELECT version_num FROM alembic_version")):
                raise BackupError("restore_failed: the backup was made by another version of the app")
            tar.extract(members["dump.sql"], tmp, filter="data")
            session.rollback()  # no open transaction of ours may hold the tables the dump drops
            restoring.set()
            try:
                with Path(tmp, "dump.sql").open("rb") as dump:
                    result = _client("mariadb", engine.url.database, stdin=dump)
            finally:
                restoring.clear()
            if result.returncode != 0:
                raise BackupError(f"restore_failed: {result.stderr.decode(errors='replace')[:300]}")
    except (tarfile.TarError, OSError, ValueError, subprocess.SubprocessError) as error:
        log(session, "ERROR", f"Restore error: {error}")
        raise BackupError(f"restore_failed: {str(error)[:300]}") from error
    except BackupError as error:
        log(session, "ERROR", f"Restore error: {error}")
        raise
    # Quotes from before a newer cleanup are cleaned again at the next start.
    set_setting(session, "cleanup_version", str(min(int(meta.get("cleanup_version", 0)), CLEANUP_VERSION)))
    session.commit()
    invalidate_cache()
    log(session, "SUCCESS", f"Restored from: {filename}")


def delete_backup(session: Session, filename: str) -> bool:
    path = path_of(filename)
    if path is None:
        return False
    path.unlink()
    log(session, "INFO", f"Deleted backup: {filename}")
    return True


def recent_log(session: Session, n: int = 20) -> list[BackupLog]:
    return list(session.scalars(select(BackupLog).order_by(BackupLog.id.desc()).limit(n)))
