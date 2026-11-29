"""Engine, sessions and the two caches every write has to keep true: the stored counts and the stats cache."""

from __future__ import annotations

import threading
import time
from collections.abc import Callable, Iterable, Iterator

from sqlalchemy import create_engine, delete, func, select, text, update
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

import settings

# One process, sync endpoints on Starlette's 40-thread pool: a connection for each thread.
# READ COMMITTED: every statement sees what other requests have committed, also late in a long cleanup.
engine = create_engine(
    settings.DATABASE_URL,
    isolation_level='READ COMMITTED',
    pool_pre_ping=True,
    pool_recycle=3600,
    pool_size=10,
    max_overflow=30,
)
SessionLocal = sessionmaker(engine, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_session() -> Iterator[Session]:
    with SessionLocal() as session:
        yield session


# Set while a restore replaces the quote tables: the public API answers 503 instead of failing halfway.
restoring = threading.Event()

_cache: dict[str, tuple[float, object]] = {}
CACHE_KEYS = 2000
_cache_lock = threading.Lock()

# The cache is this process's, the writes are not (a command-line import runs in another one): every write
# raises a counter in the database, and the cache is only good for the counter it was filled under.
_SAY = text("INSERT INTO setting (`key`, value) VALUES ('data_version', :v) ON DUPLICATE KEY UPDATE value = :v")
_ASK = text("SELECT value FROM setting WHERE `key` = 'data_version'")
_version: str | None = None
_version_asked = float('-inf')


def _follow_other_writers(now: float) -> None:
    """Ask the database for its counter, at most once a second; a new one empties the cache."""
    global _version, _version_asked
    if now - _version_asked < 1:
        return
    with engine.connect() as connection:
        version = connection.scalar(_ASK)
    with _cache_lock:
        _version_asked = now
        if version != _version:
            _version = version
            _cache.clear()


def cached[T](key: str, compute: Callable[[], T], ttl: int = 300) -> T:
    """`compute()`, kept for `ttl` seconds, or until something is written (by another process: within a
    second). Two threads may both compute a missing value; neither waits."""
    now = time.monotonic()
    _follow_other_writers(now)
    with _cache_lock:
        hit = _cache.get(key)
    if hit and now < hit[0]:
        return hit[1]  # type: ignore[return-value]
    value = compute()
    with _cache_lock:
        if len(_cache) >= CACHE_KEYS:  # search results are kept per query: forget the expired, or all
            for stale in [k for k, (expires, _) in _cache.items() if expires <= now]:
                del _cache[stale]
            if len(_cache) >= CACHE_KEYS:
                _cache.clear()
        _cache[key] = (now + ttl, value)
    return value


def invalidate_cache() -> None:
    """After any write to quotes, authors, tags or settings: this process forgets at once, every other one
    (the server, when this is the command line) within a second."""
    global _version
    version = str(time.time_ns())
    with engine.begin() as connection:
        connection.execute(_SAY, {'v': version})
    with _cache_lock:
        _version = version
        _cache.clear()


def recount(session: Session, author_ids: Iterable[int] | None = None, tag_ids: Iterable[int] | None = None) -> None:
    """Bring `quote_count` in line with the quotes (all rows, or the given ids), drop authors left without
    a quote, and clear the cache. Call after every write that adds, removes or re-assigns quotes."""
    from models import Author, Quote, Tag, quote_tags

    authors = update(Author).values(
        quote_count=select(func.count()).where(Quote.author_id == Author.id).scalar_subquery()
    )
    tags = update(Tag).values(quote_count=select(func.count()).where(quote_tags.c.tag_id == Tag.id).scalar_subquery())
    # An author without quotes goes. Asked of the quotes, not of the count: between another request's save
    # and its own recount, its new author still counts 0 and must not be taken for one.
    unquoted = delete(Author).where(
        Author.quote_count == 0, ~select(Quote.id).where(Quote.author_id == Author.id).exists()
    )
    if author_ids is not None or tag_ids is not None:
        authors = authors.where(Author.id.in_(set(author_ids or ())))
        tags = tags.where(Tag.id.in_(set(tag_ids or ())))
        unquoted = unquoted.where(Author.id.in_(set(author_ids or ())))
    session.execute(authors)
    session.execute(tags)
    session.execute(unquoted)
    session.commit()
    invalidate_cache()
