import pytest


def test_index_page(client, app):
    response = client.get('/')
    assert response.status_code == 200
    assert b'Zitatdatenbank' in response.data or b'Quote Database' in response.data
    assert 'Keine Zitate gefunden.' in response.get_data(as_text=True)  # empty database


def test_index_with_quote(client, app, make_quote):
    with app.app_context():
        make_quote(text='Testquote for index', author='TestAuthor')
    response = client.get('/')
    assert response.status_code == 200


def test_browse_empty(client, app):
    response = client.get('/browse')
    assert response.status_code == 200


def test_browse_with_quotes(client, app, make_quote):
    with app.app_context():
        for i in range(5):
            make_quote(text=f'Browse quote {i}')
    response = client.get('/browse')
    assert response.status_code == 200
    assert b'Browse quote' in response.data


def test_browse_filter_by_author(client, app, make_quote):
    with app.app_context():
        make_quote(text='Quote by Goethe', author='Goethe')
        make_quote(text='Quote by Schiller', author='Schiller')
    response = client.get('/browse?author=Goethe')
    assert response.status_code == 200
    assert b'Quote by Goethe' in response.data
    assert b'Quote by Schiller' not in response.data


def test_browse_filter_by_tag(client, app, make_quote):
    with app.app_context():
        make_quote(text='A wise quote', tags=['Wisdom'])
    response = client.get('/browse?tag=Wisdom')
    assert response.status_code == 200


def test_browse_sort(client, app, make_quote):
    with app.app_context():
        make_quote(text='First quote', author='Alpha')
        make_quote(text='Second quote', author='Beta')
    response = client.get('/browse?sort=author_az')
    assert response.status_code == 200


def test_authors_page(client, app, make_quote):
    with app.app_context():
        make_quote(author='Goethe')
        make_quote(author='Goethe')
        make_quote(author='Schiller')
    response = client.get('/browse/authors')
    assert response.status_code == 200
    assert b'Goethe' in response.data


def test_authors_letter_filter(client, app, make_quote):
    with app.app_context():
        make_quote(author='Goethe')
        make_quote(author='Schiller')
    response = client.get('/browse/authors?letter=G')
    assert response.status_code == 200
    assert b'Goethe' in response.data
    assert b'Schiller' not in response.data


def test_tags_page(client, app, make_quote):
    with app.app_context():
        make_quote(tags=['Liebe'])
        make_quote(tags=['Liebe'])
        make_quote(tags=['Natur'])
    response = client.get('/browse/tags')
    assert response.status_code == 200
    assert b'Liebe' in response.data


def test_tags_page_orders_equal_counts_by_name(client, app, make_quote):
    with app.app_context():
        for name in ['Zeit', 'Natur', 'Angst']:
            make_quote(tags=[name])
        make_quote(tags=['Liebe'])
        make_quote(tags=['Liebe'])
    html = client.get('/browse/tags').get_data(as_text=True)
    assert [html.index(t) for t in ['Liebe', 'Angst', 'Natur', 'Zeit']] == sorted(
        html.index(t) for t in ['Liebe', 'Angst', 'Natur', 'Zeit']
    )


def test_search_empty(client, app):
    response = client.get('/search')
    assert response.status_code == 200


def test_search_with_query(client, app, make_quote):
    with app.app_context():
        make_quote(text='UniqueSearchTerm in this quote')
        make_quote(text='Another quote')
    response = client.get('/search?q=UniqueSearchTerm')
    assert response.status_code == 200
    assert b'UniqueSearchTerm in this quote' in response.data  # the hit, not the echoed query
    assert b'Another quote' not in response.data


def test_search_no_results(client, app, make_quote):
    with app.app_context():
        make_quote(text='Normal quote')
    response = client.get('/search?q=xyznonexistent')
    assert response.status_code == 200
    assert 'Keine Ergebnisse gefunden.' in response.get_data(as_text=True)
    assert b'Normal quote' not in response.data


def test_quote_detail(client, app, make_quote):
    with app.app_context():
        q = make_quote(text='Detail quote text', author='DetailAuthor')
        quote_id = q.id
    response = client.get(f'/quote/{quote_id}')
    assert response.status_code == 200
    assert b'Detail quote text' in response.data


def test_quote_detail_not_found(client, app):
    response = client.get('/quote/99999')
    assert response.status_code == 404


def test_api_random(client, app, make_quote):
    with app.app_context():
        make_quote(text='API random quote')
    response = client.get('/api/random')
    assert response.status_code == 200
    data = response.get_json()
    assert 'text' in data
    assert 'author' in data
    assert 'tags' in data


def test_api_random_empty(client, app):
    response = client.get('/api/random')
    assert response.status_code == 404


def test_api_quotes(client, app, make_quote):
    with app.app_context():
        for i in range(3):
            make_quote(text=f'API quote {i}', author='TestAuthor')
    response = client.get('/api/quotes')
    assert response.status_code == 200
    data = response.get_json()
    assert len(data['quotes']) == 3
    assert data['page'] == 1
    assert 'has_next' in data
    assert data['quotes'][0]['author'] == 'TestAuthor'
    assert 'id' in data['quotes'][0]
    assert 'tags' in data['quotes'][0]


def test_api_quotes_filter_author(client, app, make_quote):
    with app.app_context():
        make_quote(text='By Goethe', author='Goethe')
        make_quote(text='By Schiller', author='Schiller')
    response = client.get('/api/quotes?author=Goethe')
    data = response.get_json()
    assert len(data['quotes']) == 1
    assert data['quotes'][0]['author'] == 'Goethe'


def test_api_quotes_filter_tag(client, app, make_quote):
    from extensions import db as _db
    from models import Tag

    with app.app_context():
        tag = Tag(name='Wisdom')
        _db.session.add(tag)
        _db.session.flush()
        q = make_quote(text='Wise quote', author='Sage')
        q.tags.append(tag)
        _db.session.commit()
        make_quote(text='Other quote', author='Other')
    response = client.get('/api/quotes?tag=Wisdom')
    data = response.get_json()
    assert len(data['quotes']) == 1
    assert 'Wisdom' in data['quotes'][0]['tags']


def test_api_quotes_search(client, app, make_quote):
    with app.app_context():
        make_quote(text='The meaning of life', author='Philosopher')
        make_quote(text='Something else', author='Other')
    response = client.get('/api/quotes?q=meaning')
    data = response.get_json()
    assert [q['text'] for q in data['quotes']] == ['The meaning of life']


def test_api_quotes_pagination(client, app, make_quote):
    with app.app_context():
        for i in range(5):
            make_quote(text=f'Paginated {i}')
    response = client.get('/api/quotes?per_page=2&page=1')
    data = response.get_json()
    assert len(data['quotes']) == 2
    assert data['has_next'] is True
    assert data['has_prev'] is False

    response = client.get('/api/quotes?per_page=2&page=2')
    data = response.get_json()
    assert len(data['quotes']) == 2
    assert data['has_prev'] is True


def test_api_quotes_per_page_capped(client, app, make_quote):
    with app.app_context():
        make_quote(text='Test')
    response = client.get('/api/quotes?per_page=999')
    data = response.get_json()
    assert data['per_page'] == 100


def test_api_quote_detail(client, app, make_quote):
    with app.app_context():
        q = make_quote(text='Detail quote', author='Author')
        qid = q.id
    response = client.get(f'/api/quotes/{qid}')
    assert response.status_code == 200
    data = response.get_json()
    assert data['id'] == qid
    assert data['text'] == 'Detail quote'
    assert data['author'] == 'Author'


def test_api_quote_detail_not_found(client, app):
    response = client.get('/api/quotes/99999')
    assert response.status_code == 404


def test_health(client, app):
    response = client.get('/health')
    assert response.status_code == 200
    data = response.get_json()
    assert data['status'] == 'ok'
    assert data['checks']['database'] == 'ok'


def test_set_lang(client, app):
    response = client.get('/set-lang/en', follow_redirects=True)
    assert response.status_code == 200
    response = client.get('/')
    assert b'Home' in response.data or b'Quote Database' in response.data


def test_set_lang_invalid(client, app):
    response = client.get('/set-lang/xx', follow_redirects=True)
    assert response.status_code == 200


def test_csp_header(client, app):
    response = client.get('/')
    assert response.status_code == 200
    csp = response.headers.get('Content-Security-Policy')
    assert csp is not None
    assert "script-src 'self' 'nonce-" in csp


def test_csp_not_on_json(client, app):
    response = client.get('/health')
    csp = response.headers.get('Content-Security-Policy')
    assert csp is None


def test_credits_page(client, app):
    response = client.get('/credits')
    assert response.status_code == 200
    assert b'Creative Commons' in response.data
    assert b'BY-SA 3.0' in response.data


def test_search_by_tag(client, app, make_quote):
    with app.app_context():
        make_quote(text='Quote with tag', tags=['Philosophy'])
    response = client.get('/search?q=Philosophy')
    assert response.status_code == 200
    assert b'Quote with tag' in response.data


def test_404_html(client, app):
    response = client.get('/nonexistent-page')
    assert response.status_code == 404
    assert b'404' in response.data


def test_404_api_quote(client, app):
    response = client.get('/api/quotes/99999')
    assert response.status_code == 404
    data = response.get_json()
    assert 'error' in data


def test_404_api_unknown_route(client, app):
    response = client.get('/api/nonexistent')
    assert response.status_code == 404
    data = response.get_json()
    assert data['status'] == 'error'


def test_security_headers(client, app):
    response = client.get('/')
    assert response.headers.get('X-Frame-Options') == 'DENY'
    assert response.headers.get('X-Content-Type-Options') == 'nosniff'


def test_negative_page_clamped(client, app, make_quote):
    with app.app_context():
        make_quote(text='Test')
    response = client.get('/browse?page=-5')
    assert response.status_code == 200


def test_negative_cursor_ignored(client, app, make_quote):
    with app.app_context():
        make_quote(text='Test')
    response = client.get('/browse?cursor=-1&sort=newest')
    assert response.status_code == 200


def test_api_per_page_zero_clamped(client, app, make_quote):
    with app.app_context():
        make_quote(text='Test')
    response = client.get('/api/quotes?per_page=0')
    data = response.get_json()
    assert data['per_page'] == 1


def test_api_negative_page_clamped(client, app, make_quote):
    with app.app_context():
        make_quote(text='Test')
    response = client.get('/api/quotes?page=-1')
    data = response.get_json()
    assert data['page'] == 1


def test_xss_in_search_escaped(client, app):
    response = client.get('/search?q=<script>alert(1)</script>')
    assert response.status_code == 200
    assert b'<script>alert(1)</script>' not in response.data


def test_xss_in_quote_escaped(client, app, make_quote):
    with app.app_context():
        make_quote(text='<script>alert("xss")</script>', author='<b>bold</b>')
    response = client.get('/browse')
    assert response.status_code == 200
    assert b'<script>alert' not in response.data
    assert b'<b>bold</b>' not in response.data


def test_search_fulltext_operators(client, app, make_quote):
    """FULLTEXT boolean operators in search should not crash."""
    with app.app_context():
        make_quote(text='A normal quote')
    for q in ['+', '-test', '"unclosed', '(', '*', '+-~']:
        response = client.get(f'/search?q={q}')
        assert response.status_code == 200, f'Search for {q!r} failed'


def test_search_like_wildcards(client, app, make_quote):
    """LIKE wildcards % and _ should not match everything."""
    with app.app_context():
        make_quote(text='Normal quote')
    for q in ('%25', '_'):  # URL-encoded %
        response = client.get(f'/search?q={q}')
        assert response.status_code == 200
        assert b'Normal quote' not in response.data


def test_api_search_fulltext_operators(client, app, make_quote):
    """API search with FULLTEXT operators should not crash."""
    with app.app_context():
        make_quote(text='A quote')
    response = client.get('/api/quotes?q=%2B')  # URL-encoded +
    assert response.status_code == 200


def test_set_lang_no_open_redirect(client, app):
    """set_lang should not redirect to external sites."""
    response = client.get('/set-lang/en', headers={'Referer': 'https://evil.com/'})
    assert response.status_code == 302
    location = response.headers['Location']
    assert 'evil.com' not in location


def test_404_uses_nav_home_key(client, app):
    """404 error page should use the nav_home translation key."""
    response = client.get('/nonexistent-page')
    assert response.status_code == 404
    # The page's own button, not the navbar's link: 'Startseite' (de), not the raw key
    assert 'class="btn btn-primary mt-3">Startseite</a>' in response.get_data(as_text=True)


def test_nlbr_filter_escapes_xss(client, app, make_quote):
    """The |nlbr filter should escape HTML before adding <br> tags."""
    with app.app_context():
        q = make_quote(text='<script>alert(1)</script> // safe text')
        qid = q.id
    response = client.get(f'/quote/{qid}')
    assert response.status_code == 200
    assert b'<script>' not in response.data
    assert b'&lt;script&gt;' in response.data


def test_quote_detail_null_author(client, app, make_quote):
    """Quote detail should handle None author without crashing."""
    with app.app_context():
        from extensions import db as _db
        from models import Quote

        q = Quote(text='No author quote', author=None)
        _db.session.add(q)
        _db.session.commit()
        qid = q.id
    response = client.get(f'/quote/{qid}')
    assert response.status_code == 200


def test_login_javascript_redirect_blocked(client, app, make_admin):
    """Login should not redirect to javascript: URLs via ?next=."""
    with app.app_context():
        make_admin(username='admin', password='secret')
    response = client.post(
        '/login?next=javascript:alert(1)',
        data={
            'username': 'admin',
            'password': 'secret',
        },
    )
    assert response.status_code == 302
    location = response.headers['Location']
    assert 'javascript' not in location


def test_login_valid_next_redirect(client, app, make_admin):
    """Login should redirect to valid relative next URL."""
    with app.app_context():
        make_admin(username='admin', password='secret')
    response = client.post(
        '/login?next=/admin/quotes',
        data={
            'username': 'admin',
            'password': 'secret',
        },
    )
    assert response.status_code == 302
    assert '/admin/quotes' in response.headers['Location']


@pytest.mark.parametrize(
    'next_page',
    ['/\\evil.example/', '///evil.example/', '/%09/evil.example/', '//evil.example/', 'https://evil.example/'],
)
def test_login_next_stays_on_this_site(client, app, make_admin, next_page):
    """Browsers take '/\\x', '///x' and '/<tab>/x' as host x; urlparse sees a path."""
    with app.app_context():
        make_admin(username='admin', password='secret')
    response = client.post(f'/login?next={next_page}', data={'username': 'admin', 'password': 'secret'})
    assert response.status_code == 302
    assert response.headers['Location'] == '/admin/'


@pytest.mark.parametrize(
    'referrer, location',
    [
        ('https://evil.example\\@localhost/', '/'),
        ('/\\evil.example/', '/'),
        ('http://localhost/quotes?page=2', 'http://localhost/quotes?page=2'),
        ('/quotes', '/quotes'),
    ],
)
def test_set_lang_returns_only_to_this_site(client, app, referrer, location):
    response = client.get('/set-lang/en', headers={'Referer': referrer})
    assert response.headers['Location'] == location


def test_templates_have_no_inline_event_handlers():
    """The CSP (script-src 'self' 'nonce-…', no 'unsafe-hashes') blocks onclick/onchange/…
    attributes, so they never run: wire controls up in a nonce'd script instead."""
    import re
    from pathlib import Path

    templates = Path(__file__).resolve().parent.parent / 'app' / 'templates'
    offenders = [
        f'{p.relative_to(templates)}: {m.group().strip()}'
        for p in sorted(templates.rglob('*.html'))
        for m in re.finditer(r'\son[a-z]+\s*=', p.read_text())
    ]
    assert offenders == []


def test_dark_theme_colors_card_text_and_placeholders(client, app):
    """Dunkel: card text and placeholders kept Bootstrap's #212529 on a #313244 background."""
    from helpers import invalidate_stats_cache, set_setting

    set_setting('theme_name', 'dunkel')
    invalidate_stats_cache()
    html = client.get('/').get_data(as_text=True)
    assert '.card { color: var(--theme-text); }' in html
    assert '.form-control::placeholder { color: var(--theme-muted); opacity: 1; }' in html
    set_setting('theme_name', 'klassisch')
    invalidate_stats_cache()
    assert '.card { color: var(--theme-text); }' not in client.get('/').get_data(as_text=True)


def test_500_page_renders_without_the_database(client, app, monkeypatch):
    """base.html needs the database (theme, site name, user): with it down, the 500 page itself failed."""
    import sys

    def down():
        raise RuntimeError('database down')

    monkeypatch.setitem(app.config, 'PROPAGATE_EXCEPTIONS', False)
    monkeypatch.setattr(sys.modules['app'], 'get_active_theme', down)
    response = client.get('/credits')
    assert response.status_code == 500
    assert 'Ein interner Fehler ist aufgetreten.' in response.get_data(as_text=True)


def test_percent_and_underscore_in_a_search_are_plain_characters(admin_client, make_quote):
    """SQLite's LIKE has no escape character unless the query names one: '100%' found nothing on the
    dev server and in these tests."""
    for text in ['Zu 100% sicher', 'Zu 1000 Prozent sicher', 'snake_case bleibt', 'snakeXcase nicht']:
        make_quote(text=text)
    for q, found in [('100%', 'Zu 100% sicher'), ('e_c', 'snake_case bleibt')]:
        data = admin_client.get('/api/quotes', query_string={'q': q}).get_json()
        assert [x['text'] for x in data['quotes']] == [found]
        for url in ('/search', '/admin/quotes'):
            page = admin_client.get(url, query_string={'q': q}).get_data(as_text=True)
            hits = [t for t in ('Zu 100% sicher', 'Zu 1000 Prozent', 'snake_case bleibt', 'snakeXcase') if t in page]
            assert hits == [found], url
