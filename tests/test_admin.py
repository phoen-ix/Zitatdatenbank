import pytest


def test_login_returns_to_the_requested_admin_page(client, app, make_admin):
    from urllib.parse import parse_qs, urlparse

    with app.app_context():
        make_admin(username='admin', password='secret')
    location = client.get('/admin/tags?q=humor').headers['Location']
    next_page = parse_qs(urlparse(location).query)['next'][0]
    assert next_page == '/admin/tags?q=humor'
    response = client.post(f'/login?next={next_page}', data={'username': 'admin', 'password': 'secret'})
    assert response.headers['Location'] == '/admin/tags?q=humor'


def test_login_page(client, app):
    response = client.get('/login')
    assert response.status_code == 200


def test_login_success(client, app, make_admin):
    with app.app_context():
        make_admin(username='admin', password='secret')
    response = client.post(
        '/login',
        data={
            'username': 'admin',
            'password': 'secret',
        },
        follow_redirects=True,
    )
    assert response.status_code == 200
    assert 'Admin-Dashboard' in response.get_data(as_text=True)


def test_login_failure(client, app, make_admin):
    with app.app_context():
        make_admin(username='admin', password='secret')
    response = client.post(
        '/login',
        data={
            'username': 'admin',
            'password': 'wrong',
        },
        follow_redirects=True,
    )
    assert response.status_code == 200
    page = response.get_data(as_text=True)
    assert 'Ungültiger Benutzername oder Passwort.' in page and 'Admin-Dashboard' not in page


def test_login_checks_a_hash_for_unknown_users(client, app, monkeypatch):
    """Unknown usernames still pay for a hash check: login timing must not reveal accounts."""
    import routes.auth as auth

    checked = []
    monkeypatch.setattr(auth, 'check_password_hash', lambda h, p: checked.append(h) or False)
    client.post('/login', data={'username': 'nobody', 'password': 'x'})
    assert checked == [auth._DUMMY_HASH]


def test_logout(client, app, make_admin):
    with app.app_context():
        make_admin(username='admin', password='secret')
    client.post('/login', data={'username': 'admin', 'password': 'secret'})
    assert client.get('/logout').status_code == 405
    response = client.post('/logout', follow_redirects=True)
    assert response.status_code == 200
    assert client.get('/admin/').status_code == 302


def test_logout_needs_the_csrf_token(admin_client, app, monkeypatch):
    """A cross-site POST (no token) must not sign the admin out."""
    monkeypatch.setitem(app.config, 'WTF_CSRF_ENABLED', True)
    admin_client.post('/logout')
    assert admin_client.get('/admin/').status_code == 200
    page = admin_client.get('/admin/').get_data(as_text=True)
    assert 'action="/logout"' in page and 'name="csrf_token"' in page


def test_admin_dashboard(admin_client, app):
    response = admin_client.get('/admin/')
    assert response.status_code == 200


def test_admin_quotes_list(admin_client, app, make_quote):
    with app.app_context():
        make_quote(text='Admin listed quote')
    response = admin_client.get('/admin/quotes')
    assert response.status_code == 200
    assert b'Admin listed quote' in response.data


def test_admin_quotes_search(admin_client, app, make_quote):
    with app.app_context():
        make_quote(text='Searchable admin quote')
        make_quote(text='Other admin quote')
    response = admin_client.get('/admin/quotes?q=Searchable')
    assert response.status_code == 200
    assert b'Searchable admin quote' in response.data
    assert b'Other admin quote' not in response.data


def test_admin_add_quote_get(admin_client, app):
    response = admin_client.get('/admin/quotes/add')
    assert response.status_code == 200


def test_admin_add_quote_post(admin_client, app):
    with app.app_context():
        response = admin_client.post(
            '/admin/quotes/add',
            data={
                'text': 'New admin quote',
                'author': 'TestAuthor',
                'tags': 'TestTag, AnotherTag',
            },
            follow_redirects=True,
        )
        assert response.status_code == 200

        from models import Quote

        q = Quote.query.filter_by(author='TestAuthor').first()
        assert q is not None
        assert q.text == 'New admin quote'
        tag_names = sorted(t.name for t in q.tags)
        assert tag_names == ['AnotherTag', 'TestTag']


def test_admin_add_quote_with_repeated_tags(admin_client, app):
    response = admin_client.post(
        '/admin/quotes/add',
        data={
            'text': 'Repeated tags',
            'author': '',
            'tags': 'a, b, a',
        },
    )
    assert response.status_code == 302
    with app.app_context():
        from models import Quote

        quote = Quote.query.filter_by(text='Repeated tags').one()
        assert sorted(t.name for t in quote.tags) == ['a', 'b']


def test_admin_add_quote_empty_text(admin_client, app):
    response = admin_client.post(
        '/admin/quotes/add',
        data={
            'text': '',
            'author': 'TestAuthor',
        },
        follow_redirects=True,
    )
    assert response.status_code == 200
    assert 'Der Zitattext fehlt.' in response.get_data(as_text=True)
    from models import Quote

    assert Quote.query.count() == 0


def test_admin_edit_quote(admin_client, app, make_quote):
    with app.app_context():
        q = make_quote(text='Original text', author='OrigAuthor', tags=['OldTag'])
        quote_id = q.id

    with app.app_context():
        response = admin_client.post(
            f'/admin/quotes/{quote_id}/edit',
            data={
                'text': 'Updated text',
                'author': 'NewAuthor',
                'tags': 'NewTag',
            },
            follow_redirects=True,
        )
        assert response.status_code == 200

        from extensions import db
        from models import Quote

        updated = db.session.get(Quote, quote_id)
        assert updated.text == 'Updated text'
        assert updated.author == 'NewAuthor'
        assert len(updated.tags) == 1
        assert updated.tags[0].name == 'NewTag'


def test_admin_delete_quote(admin_client, app, make_quote):
    with app.app_context():
        q = make_quote(text='To be deleted')
        quote_id = q.id

    response = admin_client.post(f'/admin/quotes/{quote_id}/delete', follow_redirects=True)
    assert response.status_code == 200

    with app.app_context():
        from extensions import db
        from models import Quote

        assert db.session.get(Quote, quote_id) is None


def test_admin_tags_list(admin_client, app, make_quote):
    with app.app_context():
        make_quote(tags=['Philosophy'])
    response = admin_client.get('/admin/tags')
    assert response.status_code == 200
    assert b'Philosophy' in response.data


def test_admin_add_tag(admin_client, app):
    with app.app_context():
        response = admin_client.post(
            '/admin/tags/add',
            data={
                'name': 'NewTag',
            },
            follow_redirects=True,
        )
        assert response.status_code == 200

        from models import Tag

        tag = Tag.query.filter_by(name='NewTag').first()
        assert tag is not None


def test_admin_add_duplicate_tag(admin_client, app, make_quote):
    with app.app_context():
        make_quote(tags=['Existing'])
    with app.app_context():
        response = admin_client.post(
            '/admin/tags/add',
            data={
                'name': 'Existing',
            },
            follow_redirects=True,
        )
        assert response.status_code == 200
        assert 'Tag existiert bereits.' in response.get_data(as_text=True)
        from models import Tag

        assert Tag.query.filter_by(name='Existing').count() == 1


def test_admin_delete_tag(admin_client, app, make_quote):
    with app.app_context():
        make_quote(tags=['ToDelete'])
        from models import Tag

        tag = Tag.query.filter_by(name='ToDelete').first()
        tag_id = tag.id

    response = admin_client.post(f'/admin/tags/{tag_id}/delete', follow_redirects=True)
    assert response.status_code == 200

    with app.app_context():
        from extensions import db
        from models import Tag

        assert db.session.get(Tag, tag_id) is None


def test_admin_settings_get(admin_client, app):
    response = admin_client.get('/admin/settings')
    assert response.status_code == 200


def test_admin_settings_general(admin_client, app):
    with app.app_context():
        response = admin_client.post(
            '/admin/settings',
            data={
                'tab': 'general',
                'quotes_per_page': '30',
                'site_name': 'My Quotes',
            },
            follow_redirects=True,
        )
        assert response.status_code == 200

        from helpers import get_setting

        assert get_setting('quotes_per_page') == '30'
        assert get_setting('site_name') == 'My Quotes'


def test_admin_settings_theme(admin_client, app):
    with app.app_context():
        response = admin_client.post(
            '/admin/settings',
            data={
                'tab': 'themes',
                'theme_name': 'ozean',
            },
            follow_redirects=True,
        )
        assert response.status_code == 200

        from helpers import get_setting

        assert get_setting('theme_name') == 'ozean'


def test_admin_backup_page(admin_client, app):
    response = admin_client.get('/admin/backup')
    assert response.status_code == 200


def test_admin_backup_create(admin_client, app, tmp_path):
    """Creating a backup should fail gracefully in test (no mysqldump)."""
    import backup_service

    original = backup_service.BACKUP_DIR
    backup_service.BACKUP_DIR = str(tmp_path)
    try:
        with app.app_context():
            response = admin_client.post('/admin/backup/create', follow_redirects=True)
            assert response.status_code == 200
            assert 'Backup fehlgeschlagen: ' in response.get_data(as_text=True)
            assert list(tmp_path.iterdir()) == []
    finally:
        backup_service.BACKUP_DIR = original


def test_backup_and_restore_pass_password_via_env(app, tmp_path, monkeypatch):
    """The DB password goes to mysqldump/mariadb as MYSQL_PWD, never on the command line."""
    import subprocess
    import tarfile

    import backup_service

    calls = []

    def fake_run(cmd, **kw):
        calls.append((cmd, kw['env']))
        return subprocess.CompletedProcess(cmd, 0, stderr=b'')

    monkeypatch.setattr(backup_service, '_db_pass', 's3cret')
    monkeypatch.setattr(backup_service, 'BACKUP_DIR', str(tmp_path))
    monkeypatch.setattr(backup_service.subprocess, 'run', fake_run)
    with app.app_context():
        ok, name = backup_service.run_backup()
        assert ok
        with tarfile.open(tmp_path / name, 'w:gz') as tar:
            (tmp_path / 'dump.sql').write_text('')
            tar.add(tmp_path / 'dump.sql', arcname='dump.sql')
        assert backup_service.restore_backup(name)[0]
    assert [c[0][0] for c in calls] == ['mysqldump', 'mariadb']
    for cmd, env in calls:
        assert not any('s3cret' in a for a in cmd)
        assert env['MYSQL_PWD'] == 's3cret'


def test_admin_edit_quote_get(admin_client, app, make_quote):
    with app.app_context():
        q = make_quote(text='Edit me', author='Author')
        qid = q.id
    response = admin_client.get(f'/admin/quotes/{qid}/edit')
    assert response.status_code == 200
    assert b'Edit me' in response.data


def test_admin_edit_nonexistent_quote(admin_client, app):
    response = admin_client.get('/admin/quotes/99999/edit', follow_redirects=True)
    assert response.status_code == 200


def test_admin_backup_routes_take_only_backup_names(admin_client, tmp_path, monkeypatch):
    """A name with a '/' never reaches the view (the router 404s); this one does, and is refused there."""
    import backup_service
    import routes.admin

    monkeypatch.setattr(backup_service, 'BACKUP_DIR', str(tmp_path))
    monkeypatch.setattr(routes.admin, 'BACKUP_DIR', str(tmp_path))
    (tmp_path / 'secret.tar.gz').write_bytes(b'not a backup')
    assert admin_client.get('/admin/backup/secret.tar.gz/download').status_code == 404
    for action in ('restore', 'delete'):
        assert admin_client.post(f'/admin/backup/secret.tar.gz/{action}').status_code == 404
    assert (tmp_path / 'secret.tar.gz').exists()


@pytest.mark.parametrize('posted, saved', [('abc', '20'), ('500', '100'), ('1', '5')])
def test_admin_settings_invalid_quotes_per_page(admin_client, app, posted, saved):
    """Non-numbers fall back to 20, numbers outside 5-100 are clamped."""
    with app.app_context():
        response = admin_client.post(
            '/admin/settings',
            data={
                'tab': 'general',
                'quotes_per_page': posted,
                'site_name': 'Test',
            },
            follow_redirects=True,
        )
        assert response.status_code == 200
        from helpers import get_setting

        assert get_setting('quotes_per_page') == saved


def test_admin_edit_quote_empty_text_keeps_original(admin_client, app, make_quote):
    """Editing a quote with empty text should not overwrite the original."""
    with app.app_context():
        q = make_quote(text='Original text', author='Author')
        quote_id = q.id

    with app.app_context():
        response = admin_client.post(
            f'/admin/quotes/{quote_id}/edit',
            data={
                'text': '',
                'author': 'NewAuthor',
                'tags': '',
            },
            follow_redirects=True,
        )
        assert response.status_code == 200

        from extensions import db
        from models import Quote

        updated = db.session.get(Quote, quote_id)
        assert updated.text == 'Original text'


def test_admin_edit_quote_invalidates_cache(admin_client, app, make_quote):
    """Editing a quote should invalidate the stats cache."""
    with app.app_context():
        q = make_quote(text='Cache test', author='OldAuthor')
        quote_id = q.id
    assert b'OldAuthor' in admin_client.get('/browse/authors').data  # the author list is cached now

    with app.app_context():
        response = admin_client.post(
            f'/admin/quotes/{quote_id}/edit',
            data={
                'text': 'Updated cache test',
                'author': 'NewAuthor',
                'tags': '',
            },
            follow_redirects=True,
        )
        assert response.status_code == 200
    authors = admin_client.get('/browse/authors').data
    assert b'NewAuthor' in authors and b'OldAuthor' not in authors


def test_admin_search_with_special_chars(admin_client, app, make_quote):
    """Admin search with FULLTEXT operators should not crash."""
    with app.app_context():
        make_quote(text='Normal quote')
    response = admin_client.get('/admin/quotes?q=%2B')  # +
    assert response.status_code == 200


def test_admin_settings_atomic(admin_client, app):
    """Settings save should be atomic — both values saved together."""
    with app.app_context():
        response = admin_client.post(
            '/admin/settings',
            data={
                'tab': 'general',
                'quotes_per_page': '50',
                'site_name': 'Atomic Test',
            },
            follow_redirects=True,
        )
        assert response.status_code == 200
        from helpers import get_setting

        assert get_setting('quotes_per_page') == '50'
        assert get_setting('site_name') == 'Atomic Test'


def test_login_success_is_authenticated(client, app, make_admin):
    """Login with correct credentials should grant access to admin."""
    with app.app_context():
        make_admin(username='admin', password='secret')
    client.post('/login', data={'username': 'admin', 'password': 'secret'})
    response = client.get('/admin/')
    assert response.status_code == 200


def test_login_failure_not_authenticated(client, app, make_admin):
    """Login with wrong password should not grant access to admin."""
    with app.app_context():
        make_admin(username='admin', password='secret')
    client.post('/login', data={'username': 'admin', 'password': 'wrong'})
    response = client.get('/admin/')
    assert response.status_code == 302  # redirected to login


def test_login_open_redirect_blocked(client, app, make_admin):
    """Login should not redirect to external URLs via ?next=."""
    with app.app_context():
        make_admin(username='admin', password='secret')
    response = client.post(
        '/login?next=https://evil.com/',
        data={
            'username': 'admin',
            'password': 'secret',
        },
    )
    assert response.status_code == 302
    location = response.headers['Location']
    assert 'evil.com' not in location


def test_admin_edit_quote_null_author_no_none(admin_client, app, make_quote):
    """Edit form should show empty string for None author, not literal 'None'."""
    with app.app_context():
        from extensions import db
        from models import Quote

        q = Quote(text='Null author', author=None)
        db.session.add(q)
        db.session.commit()
        qid = q.id
    response = admin_client.get(f'/admin/quotes/{qid}/edit')
    assert response.status_code == 200
    assert b'value="None"' not in response.data


def test_admin_theme_override_validates_color(admin_client, app):
    """Theme color overrides should reject non-hex values."""
    with app.app_context():
        response = admin_client.post(
            '/admin/settings',
            data={
                'tab': 'themes',
                'theme_name': 'klassisch',
                'color_navbar': 'red; } body { background: url(evil) }',
            },
            follow_redirects=True,
        )
        assert response.status_code == 200

        from helpers import get_setting

        # Malicious value should NOT be saved
        assert get_setting('theme_klassisch_color_navbar') is None


def test_admin_theme_override_validates_effects(admin_client):
    """Effect overrides of the current theme must be whole numbers."""
    from helpers import get_setting, set_setting

    set_setting('theme_name', 'hacker')
    admin_client.post(
        '/admin/settings',
        data={
            'tab': 'themes',
            'theme_name': 'hacker',
            'typing_speed': 'fast',
            'particle_count': '7.5',
        },
    )
    assert get_setting('theme_hacker_typing_speed') is None
    assert get_setting('theme_hacker_particle_count') is None
    admin_client.post(
        '/admin/settings',
        data={
            'tab': 'themes',
            'theme_name': 'hacker',
            'typing_speed': '5',
            'particle_count': '7',
        },
    )
    assert get_setting('theme_hacker_typing_speed') == '5'
    assert get_setting('theme_hacker_particle_count') == '7'


def test_german_ui_has_no_hard_coded_english(admin_client, app, make_quote, monkeypatch, tmp_path):
    """German is the default language: these labels used to be hard-coded English or borrowed
    the wrong key (authors' "all" button said "Durchsuchen", the tags filter "Zitate suchen...")."""
    import re

    import backup_service
    from extensions import db
    from models import BackupLog

    monkeypatch.setattr(backup_service, 'BACKUP_DIR', str(tmp_path))
    (tmp_path / 'zitate_backup_2026_06_15_08-00-00.tar.gz').write_bytes(b'x')
    db.session.add(BackupLog(level='INFO', message='test'))
    db.session.commit()
    make_quote(author='Goethe', tags=['Natur'])

    def page(url):
        return admin_client.get(url).get_data(as_text=True)

    browse = page('/browse?tag=Natur')
    assert 'Filter aufheben' in browse and '</i> Clear' not in browse
    assert re.search(r'>\s*Alle\s*</a>', page('/browse/authors'))
    tags = page('/admin/tags')
    assert 'placeholder="Tags suchen..."' in tags
    assert '<th style="width:100px">Zitate</th>' in tags
    dashboard = page('/admin/')
    assert 'Schnellzugriff' in dashboard and 'Neueste Zitate' in dashboard
    backup = page('/admin/backup')
    for german in ('Dateiname', 'Größe', 'Datum', 'Protokoll', 'Zeit', 'Stufe', 'Meldung'):
        assert f'>{german}</' in backup
    assert 'Der Zitattext fehlt.' in admin_client.post('/admin/quotes/add', data={'text': ''}).get_data(as_text=True)


RESTORE_URL = '/admin/backup/zitate_backup_2026_06_15_08-00-00.tar.gz/restore'


def test_restore_failure_is_translated(admin_client, monkeypatch):
    import routes.admin

    monkeypatch.setattr(routes.admin, 'restore_backup', lambda f: (False, 'Database restore failed'))
    html = admin_client.post(RESTORE_URL, follow_redirects=True).get_data(as_text=True)
    assert 'Wiederherstellung fehlgeschlagen: Database restore failed' in html


@pytest.mark.parametrize('tags, flag', [(['English'], '1'), (None, '')])
def test_restore_reruns_tag_migration_only_for_pre_tag_backups(admin_client, make_quote, monkeypatch, tags, flag):
    """A restored backup with tags keeps its untagged quotes untagged (e.g. an English quote added
    without tags); only a backup without any tags gets the migration again."""
    import routes.admin
    from helpers import get_setting, set_setting

    monkeypatch.setattr(routes.admin, 'restore_backup', lambda f: (True, 'ok'))
    set_setting('tags_migrated', '1')
    set_setting('cleanup_version', '5')
    make_quote()
    make_quote(tags=tags)
    admin_client.post(RESTORE_URL)
    assert get_setting('tags_migrated') == flag
    assert get_setting('cleanup_version') == '0'  # the cleanup re-runs on every restore


def test_theme_colour_labels_are_translated(admin_client):
    """They were the setting keys, title-cased: "Navbar", "Bg", "Card Header Bg"."""
    settings = admin_client.get('/admin/settings').get_data(as_text=True)
    assert '>Navigationsleiste</label>' in settings and '>Kartenkopf</label>' in settings
    assert '>Bg</label>' not in settings and '>Navbar</label>' not in settings


@pytest.fixture
def limited(app, monkeypatch):
    """The rate limits on (conftest turns them off), from an empty store."""
    from extensions import limiter

    monkeypatch.setattr(limiter, 'enabled', True)
    limiter.reset()
    yield
    limiter.reset()


def test_only_failed_sign_ins_count_per_address_and_account(app, client, make_admin, limited):
    """Owner decision X4 (2026-11-22): page views of /login used to count against the 10 a minute,
    so a signed-out admin opening admin links was locked out without typing a password."""
    make_admin(username='admin', password='secret')
    for _ in range(15):
        assert client.get('/login').status_code == 200
    for _ in range(3):
        assert client.post('/login', data={'username': 'admin', 'password': 'secret'}).headers['Location'] == '/admin/'
        client.post('/logout')
    for _ in range(10):
        page = client.post('/login', data={'username': 'Admin ', 'password': 'wrong'}).get_data(as_text=True)
        assert 'Ungültiger Benutzername oder Passwort.' in page
    limited_out = client.post('/login', data={'username': 'admin', 'password': 'secret'})
    assert limited_out.headers['Location'] == '/'
    assert 'Zu viele Anfragen' in client.get('/').get_data(as_text=True)
    # Another account from this address, and this account from another address, still get in.
    assert 'Ungültiger' in client.post('/login', data={'username': 'other', 'password': 'x'}).get_data(as_text=True)
    elsewhere = app.test_client().post(
        '/login', data={'username': 'admin', 'password': 'secret'}, environ_base={'REMOTE_ADDR': '198.51.100.7'}
    )
    assert elsewhere.headers['Location'] == '/admin/'


def _field(page, name):
    import re

    return re.search(rf'id="{name}"[^>]*value="([^"]*)"', page).group(1)


def test_a_refused_edit_keeps_what_the_admin_cleared(admin_client, make_quote):
    """A blank text refused the edit, and the form refilled the author and tags the admin had just
    cleared from the database: the next save put them back."""
    q = make_quote(text='Kept text', author='Old author', tags=['old'])
    page = admin_client.post(f'/admin/quotes/{q.id}/edit', data={'text': ' ', 'author': '', 'tags': ''})
    page = page.get_data(as_text=True)
    assert 'Der Zitattext fehlt.' in page
    assert (_field(page, 'author'), _field(page, 'tags')) == ('', '')


@pytest.mark.parametrize('url', ['/admin/quotes/add', '/admin/quotes/{id}/edit'])
def test_an_expired_quote_form_comes_back_with_what_was_typed(admin_client, app, make_quote, monkeypatch, url):
    """The message asked to submit again, over an empty form: the typed quote was gone."""
    from flask import g

    from models import Quote

    q = make_quote(text='Stored text', author='Stored author')
    monkeypatch.setitem(app.config, 'WTF_CSRF_ENABLED', True)
    typed = {'csrf_token': 'expired', 'text': 'Typed text', 'author': 'Typed author', 'tags': 'typed'}
    page = admin_client.post(url.format(id=q.id), data=typed).get_data(as_text=True)
    assert 'Das Formular war abgelaufen. Bitte noch einmal absenden.' in page
    assert '>Typed text</textarea>' in page
    assert (_field(page, 'author'), _field(page, 'tags')) == ('Typed author', 'typed')
    assert [(x.text, x.author) for x in Quote.query.all()] == [('Stored text', 'Stored author')]
    g.pop('_login_user', None)  # the next request is a guest's
    guest = app.test_client().post(url.format(id=q.id), data=typed)
    assert guest.status_code == 302 and 'Typed' not in guest.get_data(as_text=True)


def test_a_tag_name_of_only_spaces_is_refused_with_a_message(admin_client):
    from models import Tag

    page = admin_client.post('/admin/tags/add', data={'name': '   '}, follow_redirects=True).get_data(as_text=True)
    assert 'Der Tag-Name fehlt.' in page
    assert Tag.query.count() == 0


def test_two_backups_in_one_second_are_two_files(app, tmp_path, monkeypatch):
    """The name had seconds only: the second backup overwrote the first while the log listed two."""
    import subprocess
    from datetime import datetime

    import backup_service

    class Frozen(datetime):
        @classmethod
        def now(cls, tz=None):
            return cls(2026, 6, 15, 8, 0, 0)

    monkeypatch.setattr(backup_service, 'datetime', Frozen)
    monkeypatch.setattr(backup_service, 'BACKUP_DIR', str(tmp_path))
    monkeypatch.setattr(backup_service.subprocess, 'run', lambda cmd, **kw: subprocess.CompletedProcess(cmd, 0))
    names = [backup_service.run_backup()[1] for _ in range(2)]
    assert names == ['zitate_backup_2026_06_15_08-00-00.tar.gz', 'zitate_backup_2026_06_15_08-00-00_2.tar.gz']
    assert [b['filename'] for b in backup_service.list_backups()] == names[::-1]  # newest first


def _hidden_fields(page, action):
    """What a browser sends with the form posting to `action`: its hidden fields."""
    from html import unescape
    from re import S, escape, findall, search

    form = search(rf'<form method="POST" action="{escape(action)}".*?</form>', page, S).group(0)
    return {name: unescape(value) for name, value in findall(r'type="hidden" name="(\w+)" value="([^"]*)"', form)}


def test_edit_delete_and_tags_return_to_the_list_as_the_admin_left_it(admin_client, make_quote):
    """Owner decision D2 (2026-11-22): they went back to the bare list, so a second delete from one
    search began with a new search."""
    from html import unescape
    from re import search

    from models import Tag

    kept, doomed = make_quote(text='Listed one', tags=['listed']), make_quote(text='Listed two')
    quotes = '/admin/quotes?q=Listed&page=1'
    page = admin_client.get(quotes).get_data(as_text=True)
    edit = unescape(search(rf'href="(/admin/quotes/{kept.id}/edit[^"]*)"', page).group(1))
    assert admin_client.post(edit, data={'text': 'Listed one, edited'}).headers['Location'] == quotes
    delete = f'/admin/quotes/{doomed.id}/delete'
    assert admin_client.post(delete, data=_hidden_fields(page, delete)).headers['Location'] == quotes

    tags = '/admin/tags?q=list&page=1'
    page = admin_client.get(tags).get_data(as_text=True)
    added = admin_client.post('/admin/tags/add', data=_hidden_fields(page, '/admin/tags/add') | {'name': 'listing'})
    assert added.headers['Location'] == tags
    delete = f'/admin/tags/{Tag.query.filter_by(name="listed").one().id}/delete'
    assert admin_client.post(delete, data=_hidden_fields(page, delete)).headers['Location'] == tags


@pytest.mark.parametrize('next_url', ['https://evil.example/', '//evil.example/', '/\\evil.example/', 'javascript:x'])
def test_edit_delete_and_tags_never_return_off_site(admin_client, make_quote, next_url):
    from urllib.parse import quote

    edited, doomed = make_quote(tags=['offsite']), make_quote()
    for url, data, back in [
        (f'/admin/quotes/{edited.id}/edit?next={quote(next_url)}', {'text': 'Edited'}, '/admin/quotes'),
        (f'/admin/quotes/{doomed.id}/delete', {'next': next_url}, '/admin/quotes'),
        ('/admin/tags/add', {'name': 'new', 'next': next_url}, '/admin/tags'),
        (f'/admin/tags/{edited.tags[0].id}/delete', {'next': next_url}, '/admin/tags'),
    ]:
        assert admin_client.post(url, data=data).headers['Location'] == back, url


def test_reset_resets_the_saved_theme_while_another_card_is_selected(admin_client):
    """Owner decision D6 (2026-11-22): "Zurücksetzen" reset the card the admin had only clicked on (the page
    posted its name), and the page came back with the saved theme's colours unchanged."""
    from helpers import get_setting, set_setting

    set_setting('theme_name', 'klassisch')
    set_setting('theme_klassisch_color_navbar', '#123456')
    set_setting('theme_wald_color_navbar', '#abcdef')
    admin_client.post('/admin/settings', data={'tab': 'reset_theme', 'theme_name': 'wald'})  # wald: only selected
    assert get_setting('theme_klassisch_color_navbar') is None
    assert get_setting('theme_wald_color_navbar') == '#abcdef'


def _fresh(client):
    """`client`, with no user left in `g` by the last request (the test's app context keeps `g`)."""
    from flask import g

    g.pop('_login_user', None)
    return client


def _signed_in(client):
    return _fresh(client).get('/admin/').status_code == 200


@pytest.mark.parametrize('end', ['logout', 'create-admin', 'delete'])
def test_a_session_copied_before_a_logout_reset_or_delete_is_refused(app, client, make_admin, end):
    """Owner decision X2 (2026-11-22): the session is a signed cookie, so a copy taken before (another browser,
    a stolen cookie) stayed valid for up to 8 h after the admin signed out or got a new password."""
    from extensions import db
    from models import AdminUser

    make_admin(username='admin', password='secret')
    _fresh(client).post('/login', data={'username': 'admin', 'password': 'secret'})
    copy = app.test_client()
    copy.set_cookie('session', client.get_cookie('session').value)
    _fresh(app.test_client()).post('/login', data={'username': 'admin', 'password': 'secret'})  # elsewhere
    assert _signed_in(client) and _signed_in(copy) and _signed_in(client)  # normal requests end nothing
    if end == 'logout':
        _fresh(client).post('/logout')
    elif end == 'create-admin':
        app.test_cli_runner().invoke(args=['create-admin', '--username', 'admin', '--password', 'secret'])
    else:
        db.session.delete(AdminUser.query.one())
        db.session.commit()
    assert not _signed_in(copy)
    if end != 'delete':  # signed in again, the new session keeps working
        _fresh(client).post('/login', data={'username': 'admin', 'password': 'secret'})
        assert _signed_in(client) and _signed_in(client)
