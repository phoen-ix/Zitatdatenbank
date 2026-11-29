"""Tests run against MariaDB, the one database the app supports: start it with `scripts/test-db.sh up`.
A test that asks for `session` or `client` gets the migrated schema and leaves every table empty."""

import os

# Before the app's modules are imported. TEST_DATABASE_URL, never DATABASE_URL: every table is emptied.
os.environ['DATABASE_URL'] = os.environ.get(
    'TEST_DATABASE_URL', 'mysql+pymysql://zitate:test-db-not-a-secret@127.0.0.1:25610/zitatdatenbank?charset=utf8mb4'
)
os.environ['SECRET_KEY'] = 'test-key-not-for-production'
os.environ['ADMIN_PASSWORD'] = ''

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

import cli
from app import create_app
from db import Base, SessionLocal, engine, invalidate_cache, recount
from models import Author, Names, Quote, Tag
from security import limiter


@pytest.fixture(scope='session')
def schema():
    """The tables as the migrations make them, from nothing on every run: the way a real database
    gets them, and no leftover from an earlier run or an experiment."""
    with engine.begin() as connection:
        Base.metadata.drop_all(connection)
        connection.execute(text('DROP TABLE IF EXISTS alembic_version'))
    cli.migrate()


@pytest.fixture
def session(schema):
    invalidate_cache()
    limiter.reset()
    with SessionLocal() as session:
        yield session
    with engine.begin() as connection:  # committed rows: FULLTEXT only sees those, so no rollback trick
        for table in reversed(Base.metadata.sorted_tables):
            connection.execute(table.delete())


@pytest.fixture(scope='session')
def app():
    """The API, built once: no database is touched. (The pure cleanup tests still name it, from when
    importing their module needed an app.)"""
    return create_app()


@pytest.fixture
def client(app, session):
    return TestClient(app)


@pytest.fixture
def make_quote(session):
    """Adds a committed quote; the counts are brought up to date like after any real write."""
    made = 0

    def make(text=None, author=None, tags=(), language='en', source=None, category=None, citation=None) -> Quote:
        nonlocal made
        made += 1
        quote = Quote(
            text=text or f'Test quote number {made}',
            author_id=Names(session, Author).id(author if author is not None else f'Author{made}'),
            language=language,
            source=source,
            category=category,
            citation=citation,
        )
        quote.tags = [session.get(Tag, Names(session, Tag).id(name)) for name in tags]
        session.add(quote)
        session.commit()
        recount(session)
        return quote

    return make


@pytest.fixture
def same_minute(monkeypatch):
    """Holds the clock at the start of a minute: the limiter's windows are wall-clock minutes, and a test
    that counts requests must not run across the end of one."""
    import time

    now = time.time() // 60 * 60 + 1
    monkeypatch.setattr(time, 'time', lambda: now)
