"""Import, the startup sequence and the operator's commands."""

import re
import subprocess
import sys
import tarfile
from pathlib import Path

from sqlalchemy import func, select

import cli
import settings
from import_service import (
    classify_and_extract,
    import_quotes_from_csv,
    import_quotes_from_sql,
    parse_sql_inserts,
    tag_categories,
)
from models import AdminUser, Author, Quote, Tag, get_setting, quote_tags
from security import check_password

BACKEND = Path(__file__).resolve().parent.parent
SQL = """
CREATE TABLE `zitate` (`id` int, `zitat` text, `autor_herkunft_thema` varchar(255));
INSERT INTO `zitate` VALUES
(1,'Der Weg ist das Ziel.','Konfuzius Lehre'),
(2,'Wer rastet, der rostet.','Deutsches Sprichwort'),
(7,'Ohne Fleiß kein Preis.','Arbeit');
"""
CSV = 'quote,author,category\n"Be yourself; everyone else is already taken.",Oscar Wilde,"humor, life"\n'


def tags_of(session, quote_id):
    session.expire_all()
    return [tag.name for tag in session.get(Quote, quote_id).tags]


def test_parse_sql_inserts():
    sql = "INSERT INTO zitate VALUES (1, 'Quote text', 'Author Name'), (2, 'Another', 'Topic');"
    assert parse_sql_inserts(sql) == [(1, 'Quote text', 'Author Name'), (2, 'Another', 'Topic')]


def test_parse_sql_escaped_quotes():
    rows = parse_sql_inserts(r"INSERT INTO zitate VALUES (1, 'It''s a \'test\'', 'Author');")
    assert rows == [(1, "It's a 'test'", 'Author')]


def test_classify_source_keywords():
    assert classify_and_extract('Text', 'Deutsches Sprichwort') == ('Deutsches Sprichwort', 'Deutsches Sprichwort')


def test_classify_single_word_topic():
    assert classify_and_extract('Some quote text', 'Liebe') == ('', 'Liebe')


def test_classify_multi_word_author():
    assert classify_and_extract('Some quote', 'Albert Einstein') == ('Albert Einstein', 'Albert Einstein')


def test_sql_import_keeps_the_ids_and_sets_language_and_source(session, tmp_path):
    dump = tmp_path / 'zitate.sql'
    dump.write_text(SQL, encoding='utf-8')
    assert import_quotes_from_sql(session, str(dump), language='de', source='Zitatdatenbank') == 3

    rows = session.execute(select(Quote.id, Quote.language, Quote.source, Quote.category).order_by(Quote.id)).all()
    assert rows == [
        (1, 'de', 'Zitatdatenbank', 'Konfuzius Lehre'),
        (2, 'de', 'Zitatdatenbank', 'Deutsches Sprichwort'),
        (7, 'de', 'Zitatdatenbank', 'Arbeit'),
    ]
    assert session.get(Quote, 1).author.name == 'Konfuzius Lehre'
    assert session.get(Quote, 7).author is None  # a one-word topic is no author


def test_csv_import_makes_authors_and_tags_once_and_never_bookkeeping_tags(session):
    lines = [
        'quote,author,category',
        '"Be yourself.","Oscar Wilde, The Picture of Dorian Gray","humor, life"',
        '"I can resist everything except temptation.",Oscar Wilde,"humor, HUMOR, , life"',
        '"",Nobody,empty',
        'too short',
    ]
    assert import_quotes_from_csv(session, lines, language='en', source='Kaggle', default_tag_names=['classic']) == 2

    assert session.scalars(select(Author.name)).all() == ['Oscar Wilde']  # the work title after the comma is cut
    assert sorted(session.scalars(select(Tag.name))) == ['classic', 'humor', 'life']
    quotes = session.scalars(select(Quote).order_by(Quote.id)).all()
    assert [(q.language, q.source, q.category) for q in quotes] == [('en', 'Kaggle', None)] * 2
    assert tags_of(session, quotes[1].id) == ['classic', 'humor', 'life']  # HUMOR is humor: one link, not two


def test_import_keeps_the_order_of_a_batch_when_tagging(session):
    lines = ['quote,author,category'] + [f'"Quote {i}",Author {i},tag{i}' for i in range(25)]
    assert import_quotes_from_csv(session, lines, language='en') == 25
    for quote in session.scalars(select(Quote)):
        number = quote.text.split()[1]
        assert (quote.author.name, [t.name for t in quote.tags]) == (f'Author {number}', [f'tag{number}'])


def test_categories_become_tags_once_and_a_second_run_touches_nothing(session, make_quote):
    german = make_quote(text='Ohne Fleiß kein Preis.', language='de', category='Arbeit')
    tagged = make_quote(text='Already tagged.', tags=['life'], category='arbeit')
    plain = make_quote(text='No category.')
    proverb = make_quote(text='Wer rastet, der rostet.', author='Deutsches Sprichwort', category='deutsches Sprichwort')

    assert tag_categories(session) == 2
    assert tags_of(session, proverb.id) == []  # its category is its author, not a topic
    assert tags_of(session, german.id) == ['Arbeit']
    assert tags_of(session, tagged.id) == ['Arbeit', 'life']  # "arbeit" is the tag "Arbeit": the database decides
    assert tags_of(session, plain.id) == []
    assert session.scalar(select(func.count()).where(Quote.category.is_not(None))) == 0

    session.execute(quote_tags.delete().where(quote_tags.c.quote_id == german.id))  # the admin removes the tag
    session.commit()
    assert tag_categories(session) == 0
    assert tags_of(session, german.id) == []  # and it stays removed


def test_start_builds_an_empty_database_from_both_sources(session, tmp_path, monkeypatch):
    (tmp_path / 'zitate.sql').write_text(SQL, encoding='utf-8')
    (tmp_path / 'quotes.csv').write_text(CSV, encoding='utf-8')
    monkeypatch.setattr(settings, 'DATA_DIR', str(tmp_path))
    monkeypatch.setattr(settings, 'ADMIN_PASSWORD', 'from-the-environment')

    cli.start()

    session.expire_all()
    by_language = dict(session.execute(select(Quote.language, func.count()).group_by(Quote.language)).all())
    assert by_language == {'de': 3, 'en': 1}
    assert dict(session.execute(select(Quote.source, func.count()).group_by(Quote.source)).all()) == {
        'Zitatdatenbank': 3,
        'Kaggle': 1,
    }
    assert sorted(session.scalars(select(Tag.name))) == ['Arbeit', 'humor', 'life']  # no language or source tags
    assert tags_of(session, 7) == ['Arbeit']
    assert dict(session.execute(select(Tag.name, Tag.quote_count)).all()) == {'Arbeit': 1, 'humor': 1, 'life': 1}
    assert session.scalar(select(Author.quote_count).where(Author.name == 'Oscar Wilde')) == 1
    assert get_setting(session, 'cleanup_version') == str(cli.CLEANUP_VERSION)
    admin = session.scalar(select(AdminUser).where(AdminUser.username == 'admin'))
    assert check_password('from-the-environment', admin.password_hash)

    monkeypatch.setattr(settings, 'ADMIN_PASSWORD', 'changed-later')
    cli.start()  # a second start imports nothing and leaves the admin's password alone
    session.expire_all()
    assert session.scalar(select(func.count(Quote.id))) == 4
    assert check_password('from-the-environment', session.get(AdminUser, admin.id).password_hash)


def test_start_without_data_or_admin_password_leaves_an_empty_working_database(session, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, 'DATA_DIR', str(tmp_path))
    cli.start()
    assert session.scalar(select(func.count(Quote.id))) == 0
    assert session.scalar(select(func.count(AdminUser.id))) == 0


def test_cli_imports_and_creates_or_resets_an_admin(session, tmp_path, capsys):
    dump, quotes = tmp_path / 'zitate.sql', tmp_path / 'quotes.csv'
    dump.write_text(SQL, encoding='utf-8')
    quotes.write_text(CSV, encoding='utf-8')

    assert cli.main(['import-quotes', str(dump)]) == 0
    assert cli.main(['import-csv', str(quotes), '--language', 'en', '--default-tags', 'classic, wit']) == 0
    assert cli.main(['import-csv', str(tmp_path / 'missing.csv'), '--language', 'en']) == 1
    out = capsys.readouterr().out
    assert 'Imported 3 quotes.' in out and 'Imported 1 quotes.' in out and 'File not found' in out
    assert session.scalar(select(Tag.quote_count).where(Tag.name == 'classic')) == 1  # counted right away

    assert cli.main(['create-admin', '--username', 'operator', '--password', 'first']) == 0
    admin = session.scalar(select(AdminUser).where(AdminUser.username == 'operator'))
    assert (check_password('first', admin.password_hash), admin.session_version) == (True, 0)
    assert cli.main(['create-admin', '--username', 'operator', '--password', 'second']) == 0
    session.expire_all()
    admin = session.get(AdminUser, admin.id)
    assert (check_password('second', admin.password_hash), admin.session_version) == (True, 1)  # old sessions end
    assert 'created' in (out := capsys.readouterr().out) and 'password updated' in out


def test_the_cli_runs_as_the_container_runs_it(schema):
    """`python -m cli` in backend/, the entrypoint's and the operator's way in."""
    result = subprocess.run([sys.executable, '-m', 'cli', '--help'], cwd=BACKEND, capture_output=True, text=True)
    assert result.returncode == 0, result.stderr
    for name in ('start', 'import-quotes', 'import-csv', 'cleanup-quotes', 'create-admin'):
        assert name in result.stdout


ENTRYPOINT = BACKEND / 'entrypoint.sh'


def _run_entrypoint(data_dir):
    """entrypoint.sh with /data pointed at data_dir and without gosu (the image's user switch)."""
    script = re.sub(r'(?<!\w)/data\b', str(data_dir), ENTRYPOINT.read_text()).replace('exec gosu appuser', 'exec')
    return subprocess.run(['sh', '-c', script, 'entrypoint.sh', 'true'], capture_output=True, text=True, timeout=60)


def test_entrypoint_extracts_the_data_archive(tmp_path):
    src = tmp_path / 'src'
    src.mkdir()
    (src / 'zitate.sql').write_text('-- dump\n')
    (src / 'quotes.csv').write_text('quote,author,category\n')
    with tarfile.open(tmp_path / 'data.tar.gz', 'w:gz') as tar:
        for name in ('zitate.sql', 'quotes.csv'):
            tar.add(src / name, arcname=name)
    r = _run_entrypoint(tmp_path)
    assert r.returncode == 0, r.stderr
    assert (tmp_path / 'zitate.sql').read_text() == '-- dump\n'
    assert (tmp_path / 'quotes.csv').exists()


def test_entrypoint_stops_on_an_lfs_pointer(tmp_path):
    (tmp_path / 'data.tar.gz').write_text('version https://git-lfs.github.com/spec/v1\noid sha256:0\nsize 1\n')
    r = _run_entrypoint(tmp_path)
    assert r.returncode == 1
    assert 'git lfs pull' in r.stderr
    assert not (tmp_path / 'zitate.sql').exists()


def test_the_image_starts_the_database_work_before_the_server():
    """The Dockerfile's command: `cli start`, and only when it succeeded one uvicorn process."""
    command = re.search(r'^CMD (\[.*\])$', (BACKEND / 'Dockerfile').read_text(), re.M).group(1)
    assert 'python -m cli start && exec uvicorn app:create_app --factory' in command
    assert '--workers' not in command  # one process: the cache and the limiter live in it
