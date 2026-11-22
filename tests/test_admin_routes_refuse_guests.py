"""Every route outside PUBLIC refuses a guest and a session whose account is gone - every method of every rule.

The admin guard is written once, as admin.py's blueprint `before_request`, and the tests checked it where it
is written: 8 of the 17 admin rule x method pairs, from hand-kept lists (audit 2026-11-22). This walks the
routes Flask serves (`app.url_map`) and calls each one as every person the app knows, the refused one beside
the admin: a new route is covered the day it is added, and refuses a guest unless it is named in PUBLIC.

A refused POST must change nothing and must not send the person, once signed in, to a URL that only takes
a POST: the login's `next` used to be the action itself, so "Löschen" after signing out in another tab
ended on a 405 after signing in again.
"""

from __future__ import annotations

from urllib.parse import parse_qs, urlparse

import pytest
from flask import g, url_for
from werkzeug.exceptions import MethodNotAllowed

BACKUP = 'zitate_backup_2026_06_15_08-00-00.tar.gz'
# Endpoints anyone may call. Everything else the app serves is the admin's.
PUBLIC = {
    'main.index',
    'main.browse',
    'main.authors',
    'main.tags',
    'main.search',
    'main.quote_detail',
    'main.api_random',
    'main.api_quotes',
    'main.api_quote_detail',
    'main.credits_page',
    'main.health',
    'main.set_lang',
    'auth.login',
    'auth.logout',
    'static',
}
# What a POST would change if it got through.
FORM = {'text': 'walk', 'author': 'walk', 'tags': 'walk', 'name': 'walk', 'tab': 'general', 'site_name': 'walked'}


def _open(client, url, method):
    g.pop('_login_user', None)  # Flask-Login caches the user in `g`, which the test's app context keeps
    return client.open(url, method=method, data=FORM if method == 'POST' else None)


def _routes(app):
    return sorted(
        (rule.rule, method, rule.endpoint)
        for rule in app.url_map.iter_rules()
        for method in rule.methods - {'HEAD', 'OPTIONS'}
    )


@pytest.fixture
def world(app, make_quote, make_admin, tmp_path, monkeypatch):
    import subprocess

    import backup_service
    import routes.admin

    monkeypatch.setattr(backup_service, 'BACKUP_DIR', str(tmp_path))
    monkeypatch.setattr(routes.admin, 'BACKUP_DIR', str(tmp_path))
    failed = subprocess.CompletedProcess('mysqldump', 1, stderr=b'')
    monkeypatch.setattr(backup_service.subprocess, 'run', lambda cmd, **kw: failed)
    (tmp_path / BACKUP).write_bytes(b'not a tarball')
    quote = make_quote(tags=['walk-tag'])
    make_admin(username='admin', password='secret')
    make_admin(username='gone', password='secret')
    return {'quote_id': quote.id, 'tag_id': quote.tags[0].id, 'filename': BACKUP, 'lang': 'en', 'dir': tmp_path}


def _state(world):
    from extensions import db
    from models import BackupLog, Quote, Setting, Tag, quote_tags

    return (
        [(q.id, q.text, q.author) for q in Quote.query.order_by(Quote.id)],
        [(t.id, t.name) for t in Tag.query.order_by(Tag.id)],
        sorted(db.session.query(quote_tags).all()),
        [(s.key, s.value) for s in Setting.query.order_by(Setting.key)],
        BackupLog.query.count(),
        sorted(p.name for p in world['dir'].iterdir()),
    )


def _people(app):
    from extensions import db
    from models import AdminUser

    admin, gone, guest = app.test_client(), app.test_client(), app.test_client()
    admin.post('/login', data={'username': 'admin', 'password': 'secret'})
    gone.post('/login', data={'username': 'gone', 'password': 'secret'})
    db.session.delete(AdminUser.query.filter_by(username='gone').one())
    db.session.commit()
    return {'guest': guest, 'account removed': gone}, admin


def _url(app, endpoint, world):
    with app.test_request_context():
        rule = next(app.url_map.iter_rules(endpoint))
        return url_for(endpoint, **{arg: world[arg] for arg in rule.arguments})


def _refused(app, response) -> str | None:
    """None when `response` sends the person to sign in, and back only to a page; else what went wrong."""
    location = urlparse(response.headers.get('Location', ''))
    if response.status_code != 302 or location.path != '/login':
        return f'{response.status_code} {response.headers.get("Location")}'
    for page in parse_qs(location.query).get('next', []):
        try:
            app.url_map.bind('localhost').match(urlparse(page).path, method='GET')
        except MethodNotAllowed:
            return f'signs in to {page}, which answers a GET with 405'
    return None


def test_the_walk_sees_the_app(app):
    routes = _routes(app)
    endpoints = {endpoint for _, _, endpoint in routes}
    assert len(routes) >= 33, routes
    assert len([r for r in routes if r[2] not in PUBLIC]) >= 17
    assert PUBLIC <= endpoints, PUBLIC - endpoints
    # The guard is the admin blueprint's: everything under /admin belongs to it.
    assert all(endpoint.startswith('admin.') for rule, _, endpoint in routes if rule.startswith('/admin'))


def test_every_route_outside_public_refuses_a_guest_and_lets_the_admin_through(app, world):
    refused_people, admin = _people(app)
    wrong = []
    for rule, method, endpoint in _routes(app):
        url = _url(app, endpoint, world)
        for who, client in refused_people.items():
            before = _state(world)
            response = _open(client, url, method)
            problem = _refused(app, response)
            if endpoint in PUBLIC:
                if problem is None:
                    wrong.append(f'{who}: {method} {rule} is public but asks to sign in')
                continue
            if problem:
                wrong.append(f'{who}: {method} {rule} -> {problem}')
            if _state(world) != before:
                wrong.append(f'{who}: {method} {rule} changed the data')
        response = _open(admin, url, method)
        if response.status_code in (401, 403, 405) or response.status_code >= 500 or _refused(app, response) is None:
            wrong.append(f'admin: {method} {rule} -> {response.status_code} {response.headers.get("Location")}')
    assert wrong == []
