"""Every route outside PUBLIC refuses everyone but a signed-in admin - every method of every route.

The guard is written once, as the admin router's dependency. This walks the routes the app serves
(`app.routes`, whatever kind) and calls each one as every person the API knows, the refused ones beside
the admin: a new route is covered the day it is added, and refuses a guest unless it is named in PUBLIC.
A refused request must change nothing. (The pages have their own walk: e2e, over web/src/routes/admin.)
"""

from __future__ import annotations

import re
import subprocess

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, select

import backup_service
import cli
import security
import settings
from models import AdminUser, BackupLog, Quote, Setting, Tag, quote_tags

BACKUP = 'zitate_backup_2026_06_15_08-00-00.tar.gz'
# Route names anyone may call. Everything else the app serves is the admin's.
PUBLIC = {
    'health',
    'openapi',
    'site',
    'quotes',
    'quote_random',
    'quote_today',
    'quote_detail',
    'authors',
    'author',
    'tags',
    'tag',
    'search',
    'suggest',
    'sitemap',
    'sitemap_block',
    'login',
}
# What each write would change if it got through (by route name).
BODIES = {
    'login': {'username': 'admin', 'password': 'secret'},
    'add_quote': {'text': 'walked', 'author': 'walk', 'language': 'en', 'tags': ['walked']},
    'edit_quote': {'text': 'walked', 'author': 'walk', 'language': 'de', 'tags': ['walked']},
    'bulk': {'ids': [], 'action': 'delete'},  # the quote's id is filled in
    'add_tag': {'name': 'walked'},
    'rename_tag': {'name': 'walked'},
    'merge_tag': {'into': 0},  # the other tag's id is filled in
    'write_settings': {'site_name': 'walked', 'quotes_per_page': 7},
    'write_theme': {'name': 'hacker'},
}


def _routes(app):
    """(path, method, name) of everything the app answers, the sign-out last (it ends the walker's session).
    FastAPI keeps an included router whole instead of listing its routes: they are walked into."""
    found = []

    def walk(routes):
        for route in routes:
            if hasattr(route, 'original_router'):
                walk(route.original_router.routes)
            else:
                found.extend((route.path, method, route.name) for method in route.methods - {'HEAD', 'OPTIONS'})

    walk(app.routes)
    return sorted(found, key=lambda route: (route[2] == 'logout', route))


@pytest.fixture
def world(session, make_quote, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, 'BACKUP_DIR', str(tmp_path))
    (tmp_path / BACKUP).write_bytes(b'not a tarball')

    def client(program, *args, stdout=None, stdin=None):  # no database client is run, none is needed
        if stdout:
            stdout.write(b'-- dump')
        return subprocess.CompletedProcess(program, 0, stderr=b'')

    monkeypatch.setattr(backup_service, '_client', client)
    quote = make_quote(tags=['walk-tag', 'other-tag'])
    BODIES['bulk']['ids'] = [quote.id]
    BODIES['merge_tag']['into'] = quote.tags[0].id
    for username in ('admin', 'gone', 'leaver'):
        cli.create_admin(session, username, 'secret')
    return {
        'quote_id': quote.id,
        'tag_id': quote.tags[1].id,
        'author_id': quote.author_id,
        'filename': BACKUP,
        'kind': 'quotes',
        'block': 0,
        'dir': tmp_path,
    }


def _state(session, world):
    session.expire_all()
    return (
        session.execute(select(Quote.id, Quote.text, Quote.author_id, Quote.language).order_by(Quote.id)).all(),
        session.execute(select(Tag.id, Tag.name).order_by(Tag.id)).all(),
        sorted(session.execute(select(quote_tags)).all()),
        session.execute(select(Setting.key, Setting.value).order_by(Setting.key)).all(),
        session.execute(select(AdminUser.username, AdminUser.session_version, AdminUser.password_hash)).all(),
        session.scalar(select(BackupLog.id).order_by(BackupLog.id.desc()).limit(1)),
        sorted(p.name for p in world['dir'].iterdir()),
    )


def _people(app, session) -> tuple[dict[str, dict], dict]:
    """Headers of everyone who must be refused, and the admin's."""
    client = TestClient(app)

    def sign_in(username):
        return client.post('/api/v1/auth/login', json={'username': username, 'password': 'secret'}).json()['token']

    admin, gone, left, stays = sign_in('admin'), sign_in('gone'), sign_in('leaver'), sign_in('leaver')
    session.execute(delete(AdminUser).where(AdminUser.username == 'gone'))
    session.commit()
    assert client.post('/api/v1/auth/logout', headers={'Authorization': f'Bearer {stays}'}).status_code == 204
    payload = f'{admin.split(".")[0]}.0.{int(security.time.time()) - 60}'
    bearer = lambda token: {'Authorization': f'Bearer {token}'}  # noqa: E731
    refused = {
        'guest': {},
        'account removed': bearer(gone),
        'signed out elsewhere': bearer(left),
        'forged signature': bearer(admin.rsplit('.', 1)[0] + '.' + '0' * 64),
        'expired': bearer(f'{payload}.{security._sign(payload)}'),
        'other scheme': {'Authorization': f'Basic {admin}'},
        'token in a cookie': {'Cookie': f'token={admin}; session={admin}'},
    }
    return refused, bearer(admin)


def _call(app, route, world, headers):
    path, method, name = route
    # The URL comes from the app's own routing, not from the path found by the walk.
    url = app.url_path_for(name, **{param: world[param] for param in re.findall(r'{(\w+)', path)})
    return TestClient(app).request(method, url, headers=headers, json=BODIES.get(name))


def test_the_walk_sees_the_app(app):
    routes = _routes(app)
    names = {name for _, _, name in routes}
    assert len(routes) >= 39, routes
    assert len([route for route in routes if route[2] not in PUBLIC]) >= 23
    assert PUBLIC <= names, PUBLIC - names
    assert len(names) == len({(path, name) for path, _, name in routes})  # a name is one path: _call() relies on it
    for path, _, name in routes:  # the guard is the admin router's: what is not public lives under it
        admins = path.startswith('/api/v1/admin/') or path in ('/api/v1/auth/logout', '/api/v1/auth/me')
        assert (name in PUBLIC) != admins, path
    assert routes[-1][2] == 'logout'


def test_every_route_outside_public_refuses_all_but_the_admin_and_changes_nothing(app, session, world):
    refused, admin = _people(app, session)
    wrong = []
    for route in _routes(app):
        path, method, name = route
        for who, headers in refused.items():
            before = _state(session, world)
            response = _call(app, route, world, headers)
            if name in PUBLIC:
                if response.status_code == 401 and name != 'login':
                    wrong.append(f'{who}: {method} {path} is public but refuses')
                continue
            if (response.status_code, response.json()) != (401, {'error': 'unauthorized'}):
                wrong.append(f'{who}: {method} {path} -> {response.status_code} {response.text[:80]}')
            if _state(session, world) != before:
                wrong.append(f'{who}: {method} {path} changed the data')
    for route in _routes(app):  # only now: what the admin does changes the world the others were refused in
        response = _call(app, route, world, admin)
        if response.status_code in (401, 403, 405) or response.status_code >= 500:
            wrong.append(f'admin: {route[1]} {route[0]} -> {response.status_code} {response.text[:80]}')
    assert wrong == []
    assert (
        _call(app, ('/api/v1/auth/me', 'GET', 'me'), world, admin).status_code == 401
    )  # the walk signed the admin out
