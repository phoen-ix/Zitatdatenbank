"""The public, read-only API: what the site's pages and outside API clients read."""

from __future__ import annotations

import json
import math
import random
from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from pydantic import BaseModel, ConfigDict, computed_field
from sqlalchemy import func, select, text
from sqlalchemy.dialects.mysql import match
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session, joinedload, selectinload

import settings
from db import cached, get_session, restoring
from models import Author, Quote, Tag, get_setting, quote_tags, set_setting
from search import boolean_query, has_phrase, segments, slugify, terms
from security import limit


def available() -> None:
    if restoring.is_set():
        raise HTTPException(503, 'maintenance', headers={'Retry-After': '30'})


router = APIRouter(prefix='/api/v1', dependencies=[Depends(available)])
health_router = APIRouter()

Db = Annotated[Session, Depends(get_session)]
Language = Literal['de', 'en']
LOAD = (joinedload(Quote.author), selectinload(Quote.tags))
DEFAULT_THEME = {'name': 'klassisch', 'colors': {}, 'effects': {}}
DEFAULT_SITE_NAME = 'Zitatdatenbank'
SEARCH_HITS = 1000  # how many hits of a search can be paged through
SEARCH_MS = 3000  # a search is ended after this long
TYPICAL_LENGTH = 200  # characters of an average quote
SITEMAP_BLOCK = 50_000  # ids per sitemap file (the protocol's limit of URLs)


class Named(BaseModel):
    """An author or a tag."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    quote_count: int

    @computed_field
    @property
    def slug(self) -> str:
        return slugify(self.name)


class QuoteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    text: str
    language: str
    source: str | None
    citation: str | None
    author: Named | None
    tags: list[Named]


class QuoteDetail(QuoteOut):
    related: list[QuoteOut]  # more by the same author


class QuoteHit(QuoteOut):
    segments: list[str]  # the text in pieces, plain and matching in turn, plain first


class QuoteList(BaseModel):
    items: list[QuoteOut]
    next: int | None  # pass as `after` for the following page
    prev: int | None  # pass as `before` for the page before
    total: int | None  # unknown (null) when two filters are combined


class NamedPage(BaseModel):
    items: list[Named]
    total: int
    page: int
    pages: int


class SearchResult(BaseModel):
    items: list[QuoteHit]
    authors: list[Named]
    tags: list[Named]
    total: int  # counted up to 1001: that means "over 1000"
    page: int
    pages: int


class Suggestions(BaseModel):
    authors: list[Named]
    tags: list[Named]


class Today(BaseModel):
    date: date
    quote: QuoteOut


def per_page(session: Session) -> int:
    def read() -> int:
        try:
            return min(max(int(get_setting(session, 'quotes_per_page', '')), 5), 100)
        except ValueError:
            return settings.QUOTES_PER_PAGE

    return cached('quotes_per_page', read)


def totals(session: Session) -> dict:
    def count() -> dict:
        languages = dict(session.execute(select(Quote.language, func.count()).group_by(Quote.language)).all())
        return {
            'quotes': sum(languages.values()),
            'authors': session.scalar(select(func.count(Author.id))),
            'tags': session.scalar(select(func.count(Tag.id))),
            'languages': languages,
        }

    return cached('totals', count, ttl=60)  # also changed from outside this process (the command line)


def found[T](row: T | None) -> T:
    if row is None:
        raise HTTPException(404, 'not_found')
    return row


@health_router.get('/health')
def health(session: Db) -> dict:
    session.execute(text('SELECT 1'))  # an error here is a 503 (app.py)
    return {'status': 'ok', 'checks': {'database': 'ok'}}


@router.get('/site')
def site(session: Db) -> dict:
    """What every page needs: the site's name, page size, theme and totals."""

    def theme() -> dict:
        saved = json.loads(get_setting(session, 'theme', 'null')) or DEFAULT_THEME
        if saved['name'] == 'custom':  # the default theme in the admin's own colours
            saved['colors'] = json.loads(get_setting(session, 'theme_custom', '{}'))
        return saved

    return {
        'site_name': cached('site_name', lambda: get_setting(session, 'site_name') or DEFAULT_SITE_NAME),
        'quotes_per_page': per_page(session),
        'theme': cached('theme', theme),
        'totals': totals(session),
    }


@router.get('/quotes', dependencies=[limit(120, 'read')])
def quotes(
    session: Db,
    language: Language | None = None,
    author: int | None = None,
    tag: int | None = None,
    sort: Literal['newest', 'oldest'] = 'newest',
    after: int | None = None,
    before: int | None = None,
    limit: Annotated[int | None, Query(ge=1, le=100)] = None,
    ids: Annotated[str | None, Query(pattern=r'^\d+(,\d+){0,99}$')] = None,
) -> QuoteList:
    """Quotes by number order, newest first, a page at a time: `next` and `prev` are the ids to pass as
    `after` and `before`. Or exactly the quotes named in `ids` (comma-separated, in that order)."""
    query = select(Quote).options(*LOAD)
    if ids:
        wanted = [int(i) for i in ids.split(',')]
        by_id = {q.id: q for q in session.scalars(query.where(Quote.id.in_(wanted))).unique()}
        items = [by_id[i] for i in dict.fromkeys(wanted) if i in by_id]
        return QuoteList(items=items, next=None, prev=None, total=len(items))

    if language:
        query = query.where(Quote.language == language)
    if author:
        query = query.where(Quote.author_id == author)
    if tag:
        query = query.join(quote_tags, quote_tags.c.quote_id == Quote.id).where(quote_tags.c.tag_id == tag)

    n = limit or per_page(session)
    descending = sort == 'newest'
    backwards = before is not None and after is None
    cursor = before if backwards else after
    if cursor is not None:
        query = query.where(Quote.id < cursor if descending != backwards else Quote.id > cursor)
    order = Quote.id.desc() if descending != backwards else Quote.id.asc()
    rows = list(session.scalars(query.order_by(order).limit(n + 1)).unique())
    more, rows = len(rows) > n, rows[:n]
    if backwards:
        rows.reverse()
        prev, nxt = (rows[0].id if more else None), (rows[-1].id if rows else None)
    else:
        prev, nxt = (rows[0].id if rows and after is not None else None), (rows[-1].id if more else None)

    filters = [name for name, value in (('language', language), ('author', author), ('tag', tag)) if value]
    total = None
    if not filters:
        total = totals(session)['quotes']
    elif filters == ['language']:
        total = totals(session)['languages'].get(language, 0)
    elif filters == ['author']:
        total = session.scalar(select(Author.quote_count).where(Author.id == author)) or 0
    elif filters == ['tag']:
        total = session.scalar(select(Tag.quote_count).where(Tag.id == tag)) or 0
    return QuoteList(items=rows, next=nxt, prev=prev, total=total)


def random_quote(session: Session, language: str | None) -> Quote | None:
    """A quote picked uniformly: random ids are tried until one exists (ids are nearly dense, so the first
    usually does). Picking "the next id above a random number" would favour quotes after a gap.

    Nothing here is read from the cache: a command-line import runs in another process, and the server
    must not answer "no quotes" from a count it took before."""
    in_language = [Quote.language == language] if language else []
    lowest, highest = session.execute(select(func.min(Quote.id), func.max(Quote.id)).where(*in_language)).one()
    if lowest is None:
        return None
    for _ in range(16):
        picked = select(Quote).options(*LOAD).where(Quote.id == random.randint(lowest, highest), *in_language)
        if quote := session.scalar(picked):
            return quote
    # Sparse ids (one language among many, or many deleted): count and skip.
    count = session.scalar(select(func.count(Quote.id)).where(*in_language))
    skipped = select(Quote).options(*LOAD).where(*in_language).order_by(Quote.id).offset(random.randrange(count))
    return session.scalar(skipped.limit(1))


@router.get('/quotes/random', dependencies=[limit(30, 'random')])
def quote_random(session: Db, language: Language | None = None) -> QuoteOut:
    return found(random_quote(session, language))


@router.get('/quotes/today', dependencies=[limit(120, 'read')])
def quote_today(session: Db, language: Language | None = None) -> Today:
    """The quote of the day: picked at random on the day's first request, then the same for everyone."""
    today = date.today()
    key = f'qotd_{language or "all"}'
    day, _, quote_id = (get_setting(session, key) or '').partition(':')
    quote = session.get(Quote, int(quote_id), options=LOAD) if day == today.isoformat() else None
    if quote is None:  # a new day, or the day's quote was deleted
        quote = found(random_quote(session, language))
        set_setting(session, key, f'{today.isoformat()}:{quote.id}')
        session.commit()
    return Today(date=today, quote=quote)


@router.get('/quotes/{quote_id}', dependencies=[limit(120, 'read')])
def quote_detail(session: Db, quote_id: int) -> QuoteDetail:
    quote = found(session.get(Quote, quote_id, options=LOAD))
    quote.related = []  # not a column: read by the response model
    if quote.author_id:
        more = select(Quote).options(*LOAD).where(Quote.author_id == quote.author_id, Quote.id != quote.id)
        quote.related = list(session.scalars(more.order_by(Quote.id).limit(5)).unique())
    return quote


def named_page(
    session: Session, model: type[Author] | type[Tag], where: list, order: list, page: int, n: int, key: str
):
    total = cached(key, lambda: session.scalar(select(func.count(model.id)).where(*where)))
    items = session.scalars(select(model).where(*where).order_by(*order).offset((page - 1) * n).limit(n)).all()
    return NamedPage(items=items, total=total, page=page, pages=max(math.ceil(total / n), 1))


@router.get('/authors', dependencies=[limit(120, 'read')])
def authors(
    session: Db,
    letter: Annotated[str | None, Query(pattern=r'^[A-Za-z]$')] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> NamedPage:
    """Authors by name, optionally those starting with `letter`."""
    where = [Author.name.like(f'{letter}%')] if letter else []
    return named_page(session, Author, where, [Author.name], page, limit, f'authors:{letter}')


@router.get('/authors/{author_id}', dependencies=[limit(120, 'read')])
def author(session: Db, author_id: int) -> Named:
    return found(session.get(Author, author_id))


@router.get('/tags', dependencies=[limit(120, 'read')])
def tags(
    session: Db,
    page: Annotated[int, Query(ge=1)] = 1,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> NamedPage:
    """Tags in use, the most used first."""
    return named_page(session, Tag, [Tag.quote_count > 0], [Tag.quote_count.desc(), Tag.name], page, limit, 'tags')


@router.get('/tags/{tag_id}', dependencies=[limit(120, 'read')])
def tag(session: Db, tag_id: int) -> Named:
    return found(session.get(Tag, tag_id))


def search_terms(session: Session, q: str) -> list[str]:
    shortest = cached('ft_min_token_size', lambda: session.scalar(text('SELECT @@innodb_ft_min_token_size')), ttl=86400)
    return terms(q, int(shortest))


def names_matching(session: Session, model: type[Author] | type[Tag], words: list[str], n: int = 5) -> list:
    """The most quoted authors (or most used tags) whose name has every word, the last one as a prefix."""
    if not words:
        return []
    hit = match(model.name, against=boolean_query(words)).in_boolean_mode()
    in_use = select(model).where(hit, model.quote_count > 0)
    return list(session.scalars(in_use.order_by(model.quote_count.desc(), model.name).limit(n)))


def search_ids(
    session: Session, words: list[str], language: str | None, author: int | None, tag: int | None
) -> list[int]:
    """The ids of the best matches, best first, at most SEARCH_HITS + 1 of them, kept for five minutes
    (the following pages and the next visitor with the same words ask nothing).

    No ORDER BY, on purpose: InnoDB hands the rows of a full-text scan out by descending score, and a
    LIMIT then stops it early. With an ORDER BY (the score itself included) MariaDB first fetches every
    matching row: "love" took 1.6 s instead of 70 ms on 517k quotes, "the" 9 s instead of 0.8 s. The
    statement time limit ends the rare search that is still too broad (a common word plus a filter).

    InnoDB's score counts how often the words occur and ignores both their order and the length of the
    text, so a long passage that repeats a word beats the one-line quote someone is looking for. The
    hits fetched are therefore put in order again: texts with the words side by side as typed first,
    then by score per length (a text of typical length counts as it is)."""
    score = match(Quote.text, against=boolean_query(words)).in_boolean_mode()
    where = [score]
    if language:
        where.append(Quote.language == language)
    if author:
        where.append(Quote.author_id == author)
    if tag:
        where.append(Quote.id.in_(select(quote_tags.c.quote_id).where(quote_tags.c.tag_id == tag)))
    hits = select(Quote.id, score, Quote.text).where(*where).limit(SEARCH_HITS + 1)
    shortest = len(min(words, key=len))

    def rank(row) -> tuple[bool, float]:
        _, score, text = row
        as_typed = len(words) > 1 and has_phrase(text, words, shortest)
        return not as_typed, -score / (0.25 + 0.75 * len(text) / TYPICAL_LENGTH)

    def run() -> list[int]:
        try:
            rows = session.execute(hits.prefix_with(f'/*+ MAX_EXECUTION_TIME({SEARCH_MS}) */')).all()
            return [row[0] for row in sorted(rows, key=rank)]
        except DBAPIError as error:
            if 'interrupted' not in str(error.orig).lower():
                raise
            session.rollback()
            raise HTTPException(422, 'search_too_broad') from error

    return cached(f'search:{" ".join(words)}:{language}:{author}:{tag}', run)


@router.get('/search', dependencies=[limit(30, 'search', pages=True)])
def search(
    session: Db,
    q: Annotated[str, Query(max_length=200)] = '',
    language: Language | None = None,
    author: int | None = None,
    tag: int | None = None,
    page: Annotated[int, Query(ge=1, le=SEARCH_HITS)] = 1,
    limit: Annotated[int | None, Query(ge=1, le=100)] = None,
) -> SearchResult:
    """Quotes whose text has every word of `q` (the last one as a prefix), the best matches first, plus
    the authors and tags whose names match. The first 1000 hits can be paged through, `limit` a page
    (the site's page size unless given)."""
    words = search_terms(session, q)
    if not words:
        return SearchResult(items=[], authors=[], tags=[], total=0, page=1, pages=1)
    ids = search_ids(session, words, language, author, tag)
    n = limit or per_page(session)
    wanted = ids[:SEARCH_HITS][(page - 1) * n : page * n]
    by_id = {
        quote.id: quote for quote in session.scalars(select(Quote).options(*LOAD).where(Quote.id.in_(wanted))).unique()
    }
    rows = [by_id[quote_id] for quote_id in wanted if quote_id in by_id]
    for quote in rows:
        quote.segments = segments(quote.text, words)  # not a column: read by the response model
    return SearchResult(
        items=rows,
        authors=names_matching(session, Author, words) if page == 1 else [],
        tags=names_matching(session, Tag, words) if page == 1 else [],
        total=len(ids),
        page=page,
        pages=max(math.ceil(min(len(ids), SEARCH_HITS) / n), 1),
    )


@router.get('/suggest', dependencies=[limit(120, 'suggest')])
def suggest(session: Db, q: Annotated[str, Query(max_length=200)] = '') -> Suggestions:
    """Authors and tags to offer while someone types."""
    words = search_terms(session, q)
    return Suggestions(authors=names_matching(session, Author, words), tags=names_matching(session, Tag, words))


@router.get('/sitemap')
def sitemap(session: Db) -> dict[str, int]:
    """How many sitemap files each kind needs (ids in blocks of 50,000)."""

    def blocks(model) -> int:
        highest = session.scalar(select(func.max(model.id)))
        return highest // SITEMAP_BLOCK + 1 if highest else 0

    return cached('sitemap', lambda: {'quotes': blocks(Quote), 'authors': blocks(Author), 'tags': blocks(Tag)})


@router.get('/sitemap/{kind}/{block}')
def sitemap_block(session: Db, kind: Literal['quotes', 'authors', 'tags'], block: Annotated[int, Path(ge=0)]) -> list:
    """The ids of one block: plain ids for quotes, [id, slug] pairs for authors and tags in use."""
    first = block * SITEMAP_BLOCK
    if kind == 'quotes':
        in_block = select(Quote.id).where(Quote.id >= first, Quote.id < first + SITEMAP_BLOCK)
        return list(session.scalars(in_block.order_by(Quote.id)))
    model = Author if kind == 'authors' else Tag
    in_block = select(model.id, model.name).where(model.id >= first, model.id < first + SITEMAP_BLOCK)
    return [[row_id, slugify(name)] for row_id, name in session.execute(in_block.where(model.quote_count > 0))]
