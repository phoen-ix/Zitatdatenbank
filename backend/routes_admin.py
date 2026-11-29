"""Signing in, and everything the admin changes. Only the web server calls these (the API has no
published port): it sends the admin's token as `Authorization: Bearer`. Errors are keys the pages translate."""

from __future__ import annotations

import csv
import io
import json
import math
from collections.abc import Iterator
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, func, insert, select
from sqlalchemy.orm import Session, selectinload

import backup_service
from backup_service import BackupError
from db import SessionLocal, get_session, invalidate_cache, recount
from import_service import import_quotes_from_csv
from models import AdminUser, Author, Names, Quote, Tag, get_setting, quote_tags, set_setting
from routes_public import DEFAULT_THEME, LOAD, Language, Named, NamedPage, QuoteOut, found
from security import DUMMY_HASH, bearer_token, check_password, client_ip, limiter, make_token

Db = Annotated[Session, Depends(get_session)]
IMPORT_BYTES = 20 * 2**20  # a bigger file is the command line's (`import-csv`)
HEX = r'^#[0-9a-fA-F]{6}$'


def current_admin(request: Request, session: Db) -> AdminUser:
    """The admin a valid token belongs to: signed by us, not expired, and from before no sign-out or
    new password (those raise the account's session version)."""
    claims = bearer_token(request)
    user = session.get(AdminUser, claims[0]) if claims else None
    if user is None or user.session_version != claims[1]:
        raise HTTPException(401, 'unauthorized')
    return user


Admin = Annotated[AdminUser, Depends(current_admin)]
auth = APIRouter(prefix='/api/v1/auth', include_in_schema=False)
router = APIRouter(prefix='/api/v1/admin', include_in_schema=False, dependencies=[Depends(current_admin)])


class Login(BaseModel):
    username: str = Field(max_length=100)
    password: str = Field(max_length=1000)


@auth.post('/login')
def login(body: Login, request: Request, session: Db) -> dict:
    """Ten failed sign-ins a minute per visitor and account name, thirty per visitor: successful ones
    never count, and nobody can lock an account from another address."""
    ip, username = client_ip(request), body.username.strip()
    buckets = [(f'login:{ip}:{username.lower()}', 10), (f'login:{ip}', 30)]
    for key, allowed in buckets:
        ok, _, reset = limiter.hit(key, allowed, count=False)
        if not ok:
            raise HTTPException(429, 'rate_limited', headers={'Retry-After': str(reset)})
    user = session.scalar(select(AdminUser).where(AdminUser.username == username))
    # An unknown name is checked against a dummy hash: it takes as long as a wrong password.
    if not check_password(body.password, user.password_hash if user else DUMMY_HASH) or user is None:
        for key, allowed in buckets:
            limiter.hit(key, allowed)
        raise HTTPException(401, 'login_failed')
    token, expires = make_token(user.id, user.session_version)
    return {'token': token, 'expires': expires, 'username': user.username}


@auth.post('/logout', status_code=204)
def logout(admin: Admin, session: Db) -> None:
    """Signs this admin out everywhere: every token issued so far stops working."""
    admin.session_version += 1
    session.commit()


@auth.get('/me')
def me(admin: Admin) -> dict:
    return {'username': admin.username}


# --- Quotes ---


class QuoteIn(BaseModel):
    text: str
    author: str = ''
    citation: str = Field(default='', max_length=500)
    language: Language
    tags: list[str] = Field(default=[], max_length=100)


class Bulk(BaseModel):
    ids: list[int] = Field(min_length=1, max_length=500)
    action: Literal['delete', 'add_tag', 'remove_tag']
    tag: str = ''


def _save(session: Session, quote: Quote, body: QuoteIn) -> Quote:
    text = body.text.strip()
    if not text:
        raise HTTPException(422, 'quote_text_required')
    tags = Names(session, Tag)
    tag_ids = list(dict.fromkeys(tag_id for name in body.tags if (tag_id := tags.id(name))))  # "a, A, a" is one tag
    touched_authors = {quote.author_id}
    touched_tags = {tag.id for tag in quote.tags} | set(tag_ids)
    quote.text, quote.language, quote.citation = text, body.language, body.citation.strip() or None
    quote.author_id = Names(session, Author).id(body.author)
    quote.tags = list(session.scalars(select(Tag).where(Tag.id.in_(tag_ids)))) if tag_ids else []
    session.add(quote)
    session.commit()
    recount(session, touched_authors | {quote.author_id}, touched_tags)
    session.expire_all()
    return session.get(Quote, quote.id, options=LOAD)


@router.post('/quotes', status_code=201)
def add_quote(body: QuoteIn, session: Db) -> QuoteOut:
    return _save(session, Quote(tags=[]), body)


@router.put('/quotes/{quote_id}')
def edit_quote(quote_id: int, body: QuoteIn, session: Db) -> QuoteOut:
    return _save(session, found(session.get(Quote, quote_id, options=[selectinload(Quote.tags)])), body)


def _touched(session: Session, ids: list[int]) -> tuple[set, set]:
    authors = set(session.scalars(select(Quote.author_id).where(Quote.id.in_(ids)).distinct()))
    tags = set(session.scalars(select(quote_tags.c.tag_id).where(quote_tags.c.quote_id.in_(ids)).distinct()))
    return authors, tags


@router.delete('/quotes/{quote_id}', status_code=204)
def delete_quote(quote_id: int, session: Db) -> None:
    authors, tags = _touched(session, [quote_id])
    if not session.execute(delete(Quote).where(Quote.id == quote_id)).rowcount:
        raise HTTPException(404, 'not_found')
    recount(session, authors, tags)


@router.post('/quotes/bulk')
def bulk(body: Bulk, session: Db) -> dict:
    """Delete the quotes, or add a tag to them (made when new), or take one off. Returns how many changed."""
    if body.action == 'delete':
        authors, tags = _touched(session, body.ids)
        affected = session.execute(delete(Quote).where(Quote.id.in_(body.ids))).rowcount
        recount(session, authors, tags)
        return {'affected': affected}
    name = Names.clean(body.tag)
    if not name:
        raise HTTPException(422, 'tag_name_required')
    if body.action == 'add_tag':
        tag_id = Names(session, Tag).id(name)
        existing = select(Quote.id, tag_id).where(Quote.id.in_(body.ids))
        added = insert(quote_tags).from_select(['quote_id', 'tag_id'], existing).prefix_with('IGNORE')
        affected = session.execute(added).rowcount
    else:
        tag_id = session.scalar(select(Tag.id).where(Tag.name == name))
        links = delete(quote_tags).where(quote_tags.c.tag_id == tag_id, quote_tags.c.quote_id.in_(body.ids))
        affected = session.execute(links).rowcount if tag_id else 0
    recount(session, [], [tag_id] if tag_id else [])
    return {'affected': affected}


# --- Tags ---


class TagIn(BaseModel):
    name: str


class Merge(BaseModel):
    into: int


def _tag_name(body: TagIn) -> str:
    name = Names.clean(body.name)
    if not name:
        raise HTTPException(422, 'tag_name_required')
    return name


@router.get('/tags')
def all_tags(
    session: Db,
    q: Annotated[str, Query(max_length=200)] = '',
    page: Annotated[int, Query(ge=1)] = 1,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> NamedPage:
    """Every tag by name, unused ones too; `q` narrows to names that contain it."""
    where = [Tag.name.contains(q.strip(), autoescape=True)] if q.strip() else []
    total = session.scalar(select(func.count(Tag.id)).where(*where))
    items = session.scalars(select(Tag).where(*where).order_by(Tag.name).offset((page - 1) * limit).limit(limit)).all()
    return NamedPage(items=items, total=total, page=page, pages=max(math.ceil(total / limit), 1))


@router.post('/tags', status_code=201)
def add_tag(body: TagIn, session: Db) -> Named:
    name = _tag_name(body)
    if session.scalar(select(Tag.id).where(Tag.name == name)):
        raise HTTPException(409, 'tag_exists')
    tag = Tag(name=name)
    session.add(tag)
    session.commit()
    invalidate_cache()
    return tag


@router.patch('/tags/{tag_id}')
def rename_tag(tag_id: int, body: TagIn, session: Db) -> Named:
    """A new name; 409 when another tag has it (merge the two instead)."""
    tag, name = found(session.get(Tag, tag_id)), _tag_name(body)
    if session.scalar(select(Tag.id).where(Tag.name == name, Tag.id != tag_id)):
        raise HTTPException(409, 'tag_exists')
    tag.name = name
    session.commit()
    invalidate_cache()
    return tag


@router.post('/tags/{tag_id}/merge')
def merge_tag(tag_id: int, body: Merge, session: Db) -> Named:
    """Every quote of this tag gets the tag `into` instead; this tag is gone."""
    found(session.get(Tag, tag_id))
    target = found(session.get(Tag, body.into))
    if target.id == tag_id:
        raise HTTPException(422, 'invalid')
    moved = select(quote_tags.c.quote_id, target.id).where(quote_tags.c.tag_id == tag_id)
    session.execute(insert(quote_tags).from_select(['quote_id', 'tag_id'], moved).prefix_with('IGNORE'))
    session.execute(delete(Tag).where(Tag.id == tag_id))
    recount(session, [], [target.id])
    session.expire_all()
    return session.get(Tag, target.id)


@router.delete('/tags/{tag_id}', status_code=204)
def delete_tag(tag_id: int, session: Db) -> None:
    """One statement; the database removes the tag's links (no quote is loaded)."""
    if not session.execute(delete(Tag).where(Tag.id == tag_id)).rowcount:
        raise HTTPException(404, 'not_found')
    session.commit()
    invalidate_cache()


# --- Settings and theme ---


class SettingsIn(BaseModel):
    site_name: str = ''
    quotes_per_page: int = 20


class ThemeIn(BaseModel):
    model_config = ConfigDict(extra='forbid')

    name: str = Field(pattern=r'^[a-z]{1,30}$')
    colors: dict[Annotated[str, Field(pattern=r'^color_[a-z_]{1,30}$')], Annotated[str, Field(pattern=HEX)]] = {}
    effects: dict[Annotated[str, Field(pattern=r'^[a-z_]{1,30}$')], Annotated[int, Field(ge=0, le=10_000)]] = {}


@router.get('/settings')
def read_settings(session: Db) -> dict:
    return {
        'site_name': get_setting(session, 'site_name', ''),
        'quotes_per_page': int(get_setting(session, 'quotes_per_page', '20')),
    }


@router.put('/settings')
def write_settings(body: SettingsIn, session: Db) -> dict:
    """An empty site name means the default one; the page size is kept between 5 and 100."""
    set_setting(session, 'site_name', body.site_name.strip()[:100])
    set_setting(session, 'quotes_per_page', str(min(max(body.quotes_per_page, 5), 100)))
    session.commit()
    invalidate_cache()
    return read_settings(session)


def _theme(session: Session) -> dict:
    theme = json.loads(get_setting(session, 'theme', 'null')) or DEFAULT_THEME
    return {**theme, 'custom': json.loads(get_setting(session, 'theme_custom', '{}'))}


@router.get('/theme')
def read_theme(session: Db) -> dict:
    """The saved theme with its colour and effect overrides, and the colours of "custom"."""
    return _theme(session)


@router.put('/theme')
def write_theme(body: ThemeIn, session: Db) -> dict:
    """Switching to another theme starts it from its defaults: colours sent along are ignored. Saving the
    current theme again stores the colours and effects sent as its overrides (the caller leaves out what
    equals the default). "custom" keeps its own colours across switches."""
    saved = _theme(session)
    if body.name == 'custom':
        set_setting(session, 'theme_custom', json.dumps({**saved['custom'], **body.colors}))
        theme = {'name': 'custom', 'colors': {}, 'effects': {}}
    elif body.name != saved['name']:
        theme = {'name': body.name, 'colors': {}, 'effects': {}}
    else:
        theme = {'name': body.name, 'colors': body.colors, 'effects': body.effects}
    set_setting(session, 'theme', json.dumps(theme))
    session.commit()
    invalidate_cache()
    return _theme(session)


@router.delete('/theme')
def reset_theme(session: Db) -> dict:
    """The saved theme back to its defaults (never a theme the admin has only clicked on)."""
    saved = _theme(session)
    if saved['name'] != 'custom':
        set_setting(session, 'theme', json.dumps({'name': saved['name'], 'colors': {}, 'effects': {}}))
        session.commit()
        invalidate_cache()
    return _theme(session)


# --- Backups, import, export ---


def _one_job():
    """A backup, a restore and an import each want the tables to themselves."""
    if not backup_service.job.acquire(blocking=False):
        raise HTTPException(409, 'busy')
    try:
        yield
    finally:
        backup_service.job.release()


OneJob = Depends(_one_job)


def _backup_error(error: BackupError) -> HTTPException:
    # Not found; a file that cannot be restored (the request's fault); a dump that failed (ours).
    key, _, detail = str(error).partition(': ')
    status = {'backup_not_found': 404, 'restore_failed': 422}.get(key, 500)
    return HTTPException(status, {'error': key, 'detail': detail})


@router.get('/backups')
def backups(session: Db) -> dict:
    entries = backup_service.recent_log(session)
    return {
        'backups': backup_service.list_backups(),
        'log': [{'ran_at': e.ran_at.isoformat(), 'level': e.level, 'message': e.message} for e in entries],
    }


@router.post('/backups', status_code=201, dependencies=[OneJob])
def create_backup(session: Db) -> dict:
    try:
        return {'filename': backup_service.run_backup(session)}
    except BackupError as error:
        raise _backup_error(error) from error


@router.get('/backups/{filename}')
def download_backup(filename: str) -> FileResponse:
    return FileResponse(found(backup_service.path_of(filename)), media_type='application/gzip', filename=filename)


@router.post('/backups/{filename}/restore', status_code=204, dependencies=[OneJob])
def restore(filename: str, session: Db) -> None:
    try:
        backup_service.restore_backup(session, filename)
    except BackupError as error:
        raise _backup_error(error) from error


@router.delete('/backups/{filename}', status_code=204)
def remove_backup(filename: str, session: Db) -> None:
    if not backup_service.delete_backup(session, filename):
        raise HTTPException(404, 'backup_not_found')


@router.post('/import', dependencies=[OneJob])
def import_csv(
    request: Request,
    session: Db,
    language: Language,
    body: Annotated[bytes, Body(media_type='text/csv')],
    source: Annotated[str, Query(max_length=100)] = '',
    default_tags: Annotated[str, Query(max_length=1000)] = '',
) -> dict:
    """Quotes from a CSV (columns quote, author, category = comma-separated tags; the first line is the
    header), as they are: no cleanup runs. `language` and `source` are for the quotes whose row does not
    say its own (the export's `language`, `source` and `citation` columns do). Returns how many were imported."""
    if len(body) > IMPORT_BYTES:
        raise HTTPException(413, 'file_too_large')
    try:
        lines = io.StringIO(body.decode('utf-8-sig'), newline='')
    except UnicodeDecodeError as error:
        raise HTTPException(422, 'invalid_csv') from error
    tags = [name for name in (part.strip() for part in default_tags.split(',')) if name]
    try:
        imported = import_quotes_from_csv(
            session, lines, language=language, source=source.strip() or None, default_tag_names=tags, as_is=True
        )
    except csv.Error as error:
        session.rollback()
        raise HTTPException(422, 'invalid_csv') from error
    recount(session)
    return {'imported': imported}


def _export_rows() -> Iterator[str]:
    """Every quote as CSV, in number order, a thousand per query. Its own session: the response is
    still being sent when the request's has been closed."""
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(['quote', 'author', 'category', 'language', 'source', 'citation'])
    last_id = 0
    with SessionLocal() as session:
        while True:
            page = select(Quote).options(*LOAD).where(Quote.id > last_id).order_by(Quote.id).limit(1000)
            rows = list(session.scalars(page).unique())
            for quote in rows:
                tags = ', '.join(tag.name for tag in quote.tags)
                author = quote.author.name if quote.author else ''
                writer.writerow([quote.text, author, tags, quote.language, quote.source or '', quote.citation or ''])
            yield buffer.getvalue()
            buffer.seek(0)
            buffer.truncate()
            if not rows:
                return
            last_id = rows[-1].id
            session.expunge_all()


@router.get('/export.csv')
def export_csv() -> StreamingResponse:
    """All quotes in the import's own format (plus language, source and citation), so an export can be
    imported again."""
    filename = f'zitate_{datetime.now():%Y_%m_%d}.csv'
    headers = {'Content-Disposition': f'attachment; filename="{filename}"'}
    return StreamingResponse(_export_rows(), media_type='text/csv; charset=utf-8', headers=headers)
