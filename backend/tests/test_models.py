"""What the schema and its two helpers (Names, recount) promise."""

import threading
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import delete, select, text
from sqlalchemy.exc import IntegrityError

import db
from db import cached, invalidate_cache, recount
from models import AdminUser, Author, BackupLog, Names, Quote, Tag, get_setting, quote_tags, set_setting


def test_the_models_and_the_migrations_agree(schema):
    """A changed model needs a migration: `alembic revision --autogenerate -m "…"` in backend/."""
    command.check(Config(str(Path(__file__).resolve().parent.parent / 'alembic.ini')))


def test_the_server_indexes_short_words_and_has_no_stopwords(session):
    """docker-compose.yml's db flags: without them "to be" and "und" find nothing."""
    row = session.execute(text('SELECT @@innodb_ft_min_token_size, @@innodb_ft_enable_stopword')).one()
    assert tuple(row) == (2, 0)


def test_one_author_per_name_however_it_is_spelled(session):
    authors = Names(session, Author)
    first = authors.id('José Ortega')
    assert authors.id('Jose Ortega') == first  # the collation folds accents
    assert authors.id('JOSÉ ORTEGA') == first  # and case
    assert authors.id('  José Ortega  ') == first
    assert authors.id('José Ortega y Gasset') != first
    assert (authors.id(''), authors.id('   '), authors.id(None)) == (None, None, None)
    session.commit()
    assert session.scalars(select(Author.name).order_by(Author.id)).all() == ['José Ortega', 'José Ortega y Gasset']
    assert Names(session, Author).id('jose ortega') == first  # a new helper asks the database


def test_names_are_cut_to_the_column(session):
    long_id = Names(session, Tag).id('x' * 300)
    session.commit()
    assert len(session.get(Tag, long_id).name) == 200


def test_a_quote_reads_its_author_and_tags_and_hashes_its_text(session, make_quote):
    quote = make_quote(text='Know thyself.', author='Socrates', tags=['wisdom', 'greek'], language='en', source='x')
    session.expire_all()
    quote = session.get(Quote, quote.id)
    assert (quote.author.name, [tag.name for tag in quote.tags]) == ('Socrates', ['greek', 'wisdom'])
    assert quote.created_at and quote.updated_at and quote.category is None
    before = quote.text_hash
    assert before == session.scalar(text("SELECT CRC32('Know thyself.')"))

    quote.text = 'Know yourself.'  # the database rehashes an edited text
    session.commit()
    session.expire_all()
    assert session.get(Quote, quote.id).text_hash == session.scalar(text("SELECT CRC32('Know yourself.')")) != before


def test_a_quote_needs_text_and_language_but_no_author(session):
    session.add(Quote(text='Anonymous wisdom.', language='de'))
    session.commit()
    session.add(Quote(text='No language.'))
    with pytest.raises(IntegrityError):
        session.commit()


def test_deleting_a_tag_or_a_quote_takes_its_links_and_deleting_an_author_leaves_the_quote(session, make_quote):
    first = make_quote(author='Seneca', tags=['stoic', 'life'])
    second = make_quote(author='Seneca', tags=['stoic'])
    stoic = session.scalar(select(Tag.id).where(Tag.name == 'stoic'))

    session.execute(delete(Tag).where(Tag.id == stoic))  # one statement: no quote is loaded
    session.execute(delete(Quote).where(Quote.id == second.id))
    session.execute(delete(Author).where(Author.name == 'Seneca'))
    session.commit()
    session.expire_all()

    assert session.execute(select(quote_tags.c.quote_id, quote_tags.c.tag_id)).all() == [
        (first.id, session.scalar(select(Tag.id).where(Tag.name == 'life')))
    ]
    assert session.get(Quote, first.id).author_id is None


def test_recount_sets_the_counts_and_drops_authors_without_quotes(session, make_quote):
    kept = make_quote(author='Epictetus', tags=['stoic'])
    gone = make_quote(author='Zeno', tags=['stoic', 'paradox'])
    counts = lambda model: dict(session.execute(select(model.name, model.quote_count)).all())  # noqa: E731
    assert counts(Author) == {'Epictetus': 1, 'Zeno': 1}
    assert counts(Tag) == {'stoic': 2, 'paradox': 1}

    session.execute(delete(Quote).where(Quote.id == gone.id))
    recount(session, author_ids=[gone.author_id], tag_ids=[tag.id for tag in gone.tags])
    assert counts(Author) == {'Epictetus': 1}  # Zeno has no quote left
    assert counts(Tag) == {'stoic': 1, 'paradox': 0}  # a tag may be empty

    session.execute(text('UPDATE author SET quote_count = 99'))
    session.execute(text('UPDATE tag SET quote_count = 99'))
    recount(session)  # everything
    assert counts(Author) == {'Epictetus': 1} and counts(Tag) == {'stoic': 1, 'paradox': 0}
    assert kept.author_id is not None


def test_settings_are_read_with_a_default_and_written_over(session):
    assert get_setting(session, 'missing') is None
    assert get_setting(session, 'missing', 'default') == 'default'
    set_setting(session, 'site_name', 'Zitate')
    assert get_setting(session, 'site_name') == 'Zitate'
    set_setting(session, 'site_name', 'Quotes')
    session.commit()
    assert get_setting(session, 'site_name') == 'Quotes'


def test_admin_names_and_tag_names_are_unique(session):
    session.add_all([AdminUser(username='admin', password_hash='x'), AdminUser(username='ADMIN', password_hash='y')])
    with pytest.raises(IntegrityError):
        session.commit()
    session.rollback()
    session.add(BackupLog(level='INFO', message='Test backup message'))
    session.commit()
    assert session.scalars(select(BackupLog)).one().ran_at is not None


def test_a_recount_leaves_the_author_someone_else_has_just_saved(session):
    """Two requests save at once. Between the one's commit and its own recount its new author still
    counts 0 quotes: the other's recount ran then and took the author away, and the new quote was
    left without one."""
    author = Author(name='Just Saved')
    session.add(author)
    session.flush()
    session.add(Quote(text='Fresh.', language='en', author_id=author.id))
    session.add(Author(name='Nobody Quotes Me'))
    session.commit()  # saved, not counted yet

    recount(session, author_ids=[], tag_ids=[])  # someone else's recount: none of these is theirs
    assert session.scalars(select(Author.name).order_by(Author.name)).all() == ['Just Saved', 'Nobody Quotes Me']
    recount(session)  # and a full one keeps who has a quote, whatever the stored count says
    session.expire_all()
    assert session.execute(select(Author.name, Author.quote_count)).all() == [('Just Saved', 1)]
    assert session.scalar(select(Quote.author_id)) == author.id


def test_cached_values_are_computed_once_until_invalidated():
    calls = []
    compute = lambda: calls.append(1) or len(calls)  # noqa: E731
    invalidate_cache()
    assert [cached('k', compute), cached('k', compute)] == [1, 1]
    invalidate_cache()
    assert cached('k', compute) == 2
    assert cached('k', compute, ttl=0) == 2 and cached('other', compute, ttl=-1) == 3
    assert cached('other', compute) == 4  # expired at once


def test_a_write_in_another_process_ends_this_ones_cache_within_a_second(session, monkeypatch):
    """The command line imports while the server runs: its `invalidate_cache` cannot reach the server's
    memory, so it says so in the database, where the server looks once a second."""
    import db

    clock = [1000.0]
    monkeypatch.setattr(db.time, 'monotonic', lambda: clock[0])
    monkeypatch.setattr(db, '_version_asked', float('-inf'))
    invalidate_cache()
    assert cached('k', lambda: 'before') == 'before'
    session.execute(db._SAY, {'v': 'written elsewhere'})  # what the other process's invalidate_cache() does
    session.commit()
    clock[0] += 0.5
    assert cached('k', lambda: 'after') == 'before'  # asked a moment ago: not again yet
    clock[0] += 1
    assert cached('k', lambda: 'after') == 'after'
    assert cached('k', lambda: 'later') == 'after'  # and kept again from here on


def test_the_cache_holds_under_threads():
    invalidate_cache()
    errors = []

    def work(n):
        try:
            for i in range(300):
                assert cached(f'key{i % 7}', lambda i=i: i % 7) == i % 7
                if i % 50 == n:
                    invalidate_cache()
        except Exception as e:  # noqa: BLE001
            errors.append(e)

    threads = [threading.Thread(target=work, args=(n,)) for n in range(8)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert errors == [] and db._cache.keys() <= {f'key{i}' for i in range(7)}
