"""The public API, as an outside client and the site's own pages read it."""

from concurrent.futures import ThreadPoolExecutor
from datetime import date

import pytest
from sqlalchemy import delete
from sqlalchemy.exc import OperationalError

import routes_public
from db import invalidate_cache, recount
from models import Quote, Tag, get_setting, set_setting

QUOTE_KEYS = {'id', 'text', 'language', 'source', 'citation', 'author', 'tags'}
NAMED_KEYS = {'id', 'name', 'quote_count', 'slug'}


def ids(body):
    return [item['id'] for item in body['items']]


def get(client, url, **params):
    response = client.get(url, params=params)
    assert response.status_code == 200, response.text
    return response.json()


def test_health_reports_the_database(client, app, monkeypatch):
    assert client.get('/health').json() == {'status': 'ok', 'checks': {'database': 'ok'}}

    def down(self, statement):
        raise OperationalError('SELECT 1', {}, Exception('connection refused'))

    app.dependency_overrides[routes_public.get_session] = lambda: type('S', (), {'execute': down})()
    try:
        response = client.get('/health')
    finally:
        app.dependency_overrides.clear()
    assert response.status_code == 503
    assert response.json() == {'status': 'error', 'checks': {'database': 'error'}}


def test_site_gives_name_page_size_theme_and_totals(client, session, make_quote):
    make_quote(author='Goethe', tags=['Natur'], language='de')
    make_quote(author='Wilde', tags=['wit', 'life'])
    make_quote(author='Wilde')
    assert get(client, '/api/v1/site') == {
        'site_name': 'Zitatdatenbank',
        'quotes_per_page': 20,
        'theme': {'name': 'klassisch', 'colors': {}, 'effects': {}},
        'totals': {'quotes': 3, 'authors': 2, 'tags': 3, 'languages': {'de': 1, 'en': 2}},
    }

    set_setting(session, 'site_name', 'Meine Zitate')
    set_setting(session, 'quotes_per_page', '500')  # out of range: clamped
    set_setting(session, 'theme', '{"name": "hacker", "colors": {"color_bg": "#000000"}, "effects": {}}')
    session.commit()
    invalidate_cache()
    body = get(client, '/api/v1/site')
    assert (body['site_name'], body['quotes_per_page']) == ('Meine Zitate', 100)
    assert body['theme'] == {'name': 'hacker', 'colors': {'color_bg': '#000000'}, 'effects': {}}

    set_setting(session, 'quotes_per_page', 'many')
    session.commit()
    invalidate_cache()
    assert get(client, '/api/v1/site')['quotes_per_page'] == 20


def test_a_quote_comes_with_author_tags_language_source_and_more_by_the_author(client, make_quote):
    others = [make_quote(text=f'Other {i}', author='Oscar Wilde') for i in range(6)]
    quote = make_quote(text='Be yourself.', author='Oscar Wilde', tags=['wit', 'life'], source='Kaggle')
    make_quote(text='Someone else.', author='Mark Twain')

    body = get(client, f'/api/v1/quotes/{quote.id}')
    assert body.keys() == QUOTE_KEYS | {'related'}
    assert (body['id'], body['text'], body['language'], body['source']) == (quote.id, 'Be yourself.', 'en', 'Kaggle')
    assert body['author'] == {'id': quote.author_id, 'name': 'Oscar Wilde', 'quote_count': 7, 'slug': 'oscar-wilde'}
    assert [(tag['name'], tag['quote_count'], tag['slug']) for tag in body['tags']] == [
        ('life', 1, 'life'),
        ('wit', 1, 'wit'),
    ]
    assert [q['id'] for q in body['related']] == [q.id for q in others[:5]]  # five, in number order, not itself
    assert all(q.keys() == QUOTE_KEYS for q in body['related'])


def test_a_quote_without_an_author_has_none_and_no_related(client, make_quote):
    quote = make_quote(author='')
    body = get(client, f'/api/v1/quotes/{quote.id}')
    assert (body['author'], body['related'], body['tags'], body['source']) == (None, [], [], None)


def test_unknown_things_are_json_404s(client, make_quote):
    make_quote()
    for url in (
        '/api/v1/quotes/999999',
        '/api/v1/authors/999999',
        '/api/v1/tags/999999',
        '/api/v1/nothing',
        '/nothing',
    ):
        response = client.get(url)
        assert (response.status_code, response.json()) == (404, {'error': 'not_found'}), url
    assert client.post('/api/v1/quotes').json() == {'error': 'method_not_allowed'}


def test_bad_parameters_are_json_422s_that_name_the_field(client):
    for url, field in [
        ('/api/v1/quotes?limit=0', 'limit'),
        ('/api/v1/quotes?limit=101', 'limit'),
        ('/api/v1/quotes?language=fr', 'language'),
        ('/api/v1/quotes?sort=random', 'sort'),
        ('/api/v1/quotes?after=abc', 'after'),
        ('/api/v1/quotes?ids=1;2', 'ids'),
        ('/api/v1/quotes/abc', 'quote_id'),
        ('/api/v1/authors?letter=ab', 'letter'),
        ('/api/v1/authors?page=0', 'page'),
        ('/api/v1/search?q=x&page=1001', 'page'),
        ('/api/v1/sitemap/quotes/-1', 'block'),
        ('/api/v1/sitemap/admins/0', 'kind'),
    ]:
        response = client.get(url)
        assert (response.status_code, response.json()) == (422, {'error': 'invalid', 'fields': [field]}), url


def test_quotes_page_forward_and_back_newest_first(client, make_quote):
    made = [make_quote().id for _ in range(7)]
    newest_first = made[::-1]

    first = get(client, '/api/v1/quotes', limit=3)
    assert (ids(first), first['prev'], first['total']) == (newest_first[:3], None, 7)
    second = get(client, '/api/v1/quotes', limit=3, after=first['next'])
    assert ids(second) == newest_first[3:6]
    third = get(client, '/api/v1/quotes', limit=3, after=second['next'])
    assert (ids(third), third['next']) == (newest_first[6:], None)

    back = get(client, '/api/v1/quotes', limit=3, before=third['prev'])
    assert ids(back) == ids(second)
    back_again = get(client, '/api/v1/quotes', limit=3, before=back['prev'])
    assert (ids(back_again), back_again['prev']) == (ids(first), None)
    assert back_again['next'] == first['next']

    beyond = get(client, '/api/v1/quotes', limit=3, after=made[0])
    assert (beyond['items'], beyond['next'], beyond['prev']) == ([], None, None)


def test_quotes_page_oldest_first_too(client, make_quote):
    made = [make_quote().id for _ in range(5)]
    first = get(client, '/api/v1/quotes', limit=2, sort='oldest')
    second = get(client, '/api/v1/quotes', limit=2, sort='oldest', after=first['next'])
    last = get(client, '/api/v1/quotes', limit=2, sort='oldest', after=second['next'])
    assert ids(first) + ids(second) + ids(last) == made
    assert (last['next'], ids(get(client, '/api/v1/quotes', limit=2, sort='oldest', before=last['prev']))) == (
        None,
        made[2:4],
    )


def test_the_page_size_is_the_sites_unless_asked(client, session, make_quote):
    for _ in range(7):
        make_quote()
    set_setting(session, 'quotes_per_page', '5')
    session.commit()
    invalidate_cache()
    assert len(get(client, '/api/v1/quotes')['items']) == 5
    assert len(get(client, '/api/v1/quotes', limit=6)['items']) == 6


def test_quotes_filter_by_language_author_and_tag_with_their_totals(client, make_quote):
    german = make_quote(author='Goethe', tags=['Natur'], language='de')
    wilde_wit = make_quote(author='Wilde', tags=['wit', 'life'])
    wilde = make_quote(author='Wilde', tags=['life'])
    twain = make_quote(author='Twain', tags=['wit'])
    wit = wilde_wit.tags[1].id if wilde_wit.tags[1].name == 'wit' else wilde_wit.tags[0].id

    def listed(**params):
        body = get(client, '/api/v1/quotes', **params)
        return ids(body), body['total']

    assert listed() == ([twain.id, wilde.id, wilde_wit.id, german.id], 4)
    assert listed(language='de') == ([german.id], 1)
    assert listed(language='en') == ([twain.id, wilde.id, wilde_wit.id], 3)
    assert listed(author=wilde.author_id) == ([wilde.id, wilde_wit.id], 2)
    assert listed(tag=wit) == ([twain.id, wilde_wit.id], 2)
    assert listed(tag=wit, author=wilde.author_id) == ([wilde_wit.id], None)  # combined: the total is not known
    assert listed(tag=wit, language='de') == ([], None)
    assert listed(author=999999) == ([], 0)

    paged = get(client, '/api/v1/quotes', tag=wit, limit=1)
    assert (ids(paged), ids(get(client, '/api/v1/quotes', tag=wit, limit=1, after=paged['next']))) == (
        [twain.id],
        [wilde_wit.id],
    )


def test_quotes_by_ids_come_in_the_order_asked_without_the_missing_ones(client, make_quote):
    a, b, c = (make_quote().id for _ in range(3))
    body = get(client, '/api/v1/quotes', ids=f'{c},{a},999999,{c},{b}')
    assert (ids(body), body['total'], body['next'], body['prev']) == ([c, a, b], 3, None, None)


def test_a_random_quote_is_any_quote_of_the_language(client, session, make_quote):
    assert client.get('/api/v1/quotes/random').status_code == 404  # an empty database
    german = make_quote(language='de')
    english = [make_quote().id for _ in range(3)]
    session.execute(delete(Quote).where(Quote.id == english[1]))  # a gap in the ids
    recount(session)

    seen = {get(client, '/api/v1/quotes/random')['id'] for _ in range(25)}
    assert seen == {german.id, english[0], english[2]}
    assert get(client, '/api/v1/quotes/random', language='de')['id'] == german.id


def test_quotes_imported_from_the_command_line_are_served_at_once(client, session):
    """The import runs in another process: whatever this one remembers, it must not answer "no quotes"."""
    assert client.get('/api/v1/quotes/random').status_code == 404
    assert get(client, '/api/v1/site')['totals']['quotes'] == 0  # remembered for a minute
    session.add(Quote(text="Imported behind the server's back.", language='de'))  # no cache is told
    session.commit()
    assert get(client, '/api/v1/site')['totals']['quotes'] == 0  # (the import's own recount says so: test_models)
    assert get(client, '/api/v1/quotes/random')['text'] == "Imported behind the server's back."
    assert get(client, '/api/v1/quotes/random', language='de')['language'] == 'de'
    assert get(client, '/api/v1/quotes/today')['quote']['language'] == 'de'
    assert len(get(client, '/api/v1/quotes')['items']) == 1


def test_a_random_quote_is_found_among_sparse_ids(client, session, make_quote, monkeypatch):
    """One German quote among many ids: the random tries miss, counting and skipping finds it."""
    german = make_quote(language='de')
    for _ in range(3):
        make_quote()
    last_german = make_quote(language='de')
    monkeypatch.setattr(routes_public.random, 'randint', lambda low, high: german.id + 1)  # always an English id
    assert {get(client, '/api/v1/quotes/random', language='de')['id'] for _ in range(12)} == {german.id, last_german.id}


def test_everyone_gets_the_same_quote_of_the_day_until_it_is_deleted(client, session, make_quote):
    assert client.get('/api/v1/quotes/today').status_code == 404
    german = make_quote(language='de')
    for _ in range(5):
        make_quote()

    today = get(client, '/api/v1/quotes/today')
    assert today['date'] == date.today().isoformat() and today['quote'].keys() == QUOTE_KEYS
    assert {get(client, '/api/v1/quotes/today')['quote']['id'] for _ in range(10)} == {today['quote']['id']}
    assert get(client, '/api/v1/quotes/today', language='de')['quote']['id'] == german.id  # its own pick

    session.execute(delete(Quote).where(Quote.id == today['quote']['id']))
    recount(session)
    again = get(client, '/api/v1/quotes/today')['quote']['id']
    assert again != today['quote']['id']
    assert get(client, '/api/v1/quotes/today')['quote']['id'] == again


def test_yesterdays_quote_of_the_day_is_replaced(client, session, make_quote):
    old, new = make_quote(), make_quote()
    set_setting(session, 'qotd_all', f'2020-01-01:{old.id}')
    session.execute(delete(Quote).where(Quote.id == new.id))  # only `old` could be picked again...
    recount(session)
    assert get(client, '/api/v1/quotes/today')['quote']['id'] == old.id
    assert get_setting(session, 'qotd_all') == f'{date.today().isoformat()}:{old.id}'  # ...and today's date is stored


def test_authors_are_listed_by_name_by_letter_and_in_pages(client, make_quote):
    for name in ('Zeno', 'aristotle', 'Äsop', 'Bacon', 'Aurelius'):
        make_quote(author=name)
    make_quote(author='Bacon')

    body = get(client, '/api/v1/authors')
    assert [a['name'] for a in body['items']] == ['aristotle', 'Äsop', 'Aurelius', 'Bacon', 'Zeno']
    assert (body['total'], body['page'], body['pages']) == (5, 1, 1)
    assert all(a.keys() == NAMED_KEYS for a in body['items'])
    assert {a['name']: a['quote_count'] for a in body['items']}['Bacon'] == 2

    letter_a = get(client, '/api/v1/authors', letter='a')
    assert ([a['name'] for a in letter_a['items']], letter_a['total']) == (['aristotle', 'Äsop', 'Aurelius'], 3)

    second = get(client, '/api/v1/authors', limit=2, page=2)
    assert ([a['name'] for a in second['items']], second['pages']) == (['Aurelius', 'Bacon'], 3)
    assert get(client, '/api/v1/authors', limit=2, page=9)['items'] == []

    bacon = next(a for a in body['items'] if a['name'] == 'Bacon')
    assert get(client, f'/api/v1/authors/{bacon["id"]}') == bacon


def test_tags_in_use_are_listed_most_used_first(client, session, make_quote):
    make_quote(tags=['life', 'wit'])
    make_quote(tags=['life', 'Art'])
    make_quote(tags=['life', 'art', 'wit'])
    make_quote(tags=['zen'])
    session.add(Tag(name='unused'))
    session.commit()
    invalidate_cache()

    body = get(client, '/api/v1/tags')
    assert [(t['name'], t['quote_count']) for t in body['items']] == [('life', 3), ('Art', 2), ('wit', 2), ('zen', 1)]
    assert (body['total'], body['pages']) == (4, 1)
    assert [t['name'] for t in get(client, '/api/v1/tags', limit=2, page=2)['items']] == ['wit', 'zen']
    life = body['items'][0]
    assert get(client, f'/api/v1/tags/{life["id"]}') == life


@pytest.fixture
def library(make_quote):
    return {
        'beauty': make_quote(text='Life is beautiful, and beauty is truth.', author='John Keats', tags=['beauty']),
        'life': make_quote(text='Life is what happens to you.', author='John Lennon', tags=['life', 'plans']),
        'living': make_quote(text='To live is the rarest thing in the world.', author='Oscar Wilde', tags=['life']),
        'leben': make_quote(text='Das Leben ist schön, über allen Gipfeln ist Ruh.', author='Goethe', language='de'),
        'be': make_quote(text='To be, or not to be.', author='William Shakespeare', tags=['existence']),
    }


def found(client, q, **params):
    return ids(get(client, '/api/v1/search', q=q, **params))


def test_search_needs_every_word_and_takes_the_last_as_a_prefix(client, library):
    assert set(found(client, 'life')) == {library['beauty'].id, library['life'].id}
    assert found(client, 'life beaut') == [library['beauty'].id]  # "beaut" is still being typed
    assert found(client, 'life zebra') == []
    assert found(client, 'LIFE HAPPENS') == [library['life'].id]
    assert found(client, 'uber gipfeln') == [library['leben'].id]  # accents fold
    assert set(found(client, 'to be')) == {library['be'].id}  # two-letter words and "stopwords" are indexed
    assert found(client, 'liv') == [library['living'].id]


def test_search_ranks_by_how_much_of_a_text_the_words_are(client, make_quote):
    """The query has no ORDER BY (routes_public.search_ids says why): this is what holds it to the order."""
    filler = 'said many people in many long sentences about many other things, again and again and again'
    made = {
        'once in a long passage': make_quote(text=f'Hope is a waking dream, {filler}, {filler}, {filler}.'),
        'not at all': make_quote(text=f'Nothing to find here, {filler}.'),
        'three times in a line': make_quote(text='Hope, hope, hope.'),
        'once in a line': make_quote(text='Hope dies last.'),
        'three times in a long passage': make_quote(text=f'Hope for hope and hope again, {filler}, {filler}.'),
    }
    for i in range(30):  # enough other rows that "hope" is a rare word, as in a real collection
        make_quote(text=f'Unrelated wisdom number {i} about patience and time.')
    order = [next(label for label, quote in made.items() if quote.id == i) for i in found(client, 'hope')]
    assert order == [
        'three times in a line',
        'once in a line',
        'three times in a long passage',
        'once in a long passage',
    ]


def test_search_puts_the_words_as_typed_before_the_same_words_apart(client, make_quote):
    apart = make_quote(text='Be kind. Be yourself, yourself! Everyone else can be everyone else.')  # every word twice
    typed = make_quote(text='Be yourself; everyone else is already taken, as someone once said to someone else.')
    other_order = make_quote(text='Everyone else: be yourself.')
    for i in range(30):
        make_quote(text=f'Unrelated wisdom number {i} about patience and time.')
    order = found(client, 'be yourself everyone else')
    assert order[0] == typed.id and set(order[1:]) == {other_order.id, apart.id}
    assert found(client, 'be yourself everyone el')[0] == typed.id  # still typing the last word


def test_a_new_quote_is_found_at_once_although_results_are_kept(client, make_quote):
    first = make_quote(text='Serendipity favours the prepared.')
    assert found(client, 'serendipity') == [first.id]
    second = make_quote(text='Serendipity again.')  # a write forgets the kept results
    assert set(found(client, 'serendipity')) == {first.id, second.id}


def test_only_the_first_hits_of_a_search_can_be_paged_through(client, session, make_quote, monkeypatch):
    for i in range(6):
        make_quote(text=f'Abundance number {i}')
    set_setting(session, 'quotes_per_page', '5')
    session.commit()
    invalidate_cache()
    monkeypatch.setattr(routes_public, 'SEARCH_HITS', 5)
    first = get(client, '/api/v1/search', q='abundance')
    assert (len(first['items']), first['total'], first['pages']) == (5, 6, 1)  # 6 = "more than 5"
    assert get(client, '/api/v1/search', q='abundance', page=2)['items'] == []


def test_a_search_that_runs_too_long_is_ended_and_says_so(client, session, make_quote, monkeypatch):
    make_quote(text='The the the.')
    assert routes_public.SEARCH_MS == 3000 and found(client, 'the')  # in time: an answer
    interrupted = OperationalError(
        'SELECT', {}, Exception("(1969, 'Query was interrupted: execution time limit 3 sec exceeded')")
    )
    real = type(session).execute

    def execute(self, statement, *args, **kwargs):
        if 'MAX_EXECUTION_TIME(3000)' in str(statement.compile(dialect=session.bind.dialect)):
            raise interrupted
        return real(self, statement, *args, **kwargs)

    monkeypatch.setattr(type(session), 'execute', execute)
    response = client.get('/api/v1/search', params={'q': 'the the'})
    assert (response.status_code, response.json()) == (422, {'error': 'search_too_broad'})


def test_search_marks_the_hits_and_lists_matching_authors_and_tags(client, library):
    body = get(client, '/api/v1/search', q='life')
    assert all(item.keys() == QUOTE_KEYS | {'segments'} for item in body['items'])
    by_id = {item['id']: item['segments'] for item in body['items']}
    assert by_id[library['life'].id] == ['', 'Life', ' is what happens to you.']
    assert all(''.join(item['segments']) == item['text'] for item in body['items'])
    assert [(t['name'], t['quote_count']) for t in body['tags']] == [('life', 2)]
    assert body['authors'] == []
    assert (body['total'], body['page'], body['pages']) == (2, 1, 1)

    john = get(client, '/api/v1/search', q='john')
    assert (john['items'], [a['name'] for a in john['authors']]) == ([], ['John Keats', 'John Lennon'])
    assert [a['name'] for a in get(client, '/api/v1/search', q='shakes')['authors']] == ['William Shakespeare']


def test_search_filters_by_language_author_and_tag(client, library):
    life_tag = next(tag.id for tag in library['life'].tags if tag.name == 'life')
    assert found(client, 'is', language='de') == [library['leben'].id]
    assert set(found(client, 'is', language='en')) == {library['beauty'].id, library['life'].id, library['living'].id}
    assert found(client, 'is', author=library['living'].author_id) == [library['living'].id]
    assert set(found(client, 'is', tag=life_tag)) == {library['life'].id, library['living'].id}
    assert found(client, 'is', tag=life_tag, language='en', author=library['life'].author_id) == [library['life'].id]


def test_search_without_words_finds_nothing_and_operators_are_just_text(client, library):
    empty = {'items': [], 'authors': [], 'tags': [], 'total': 0, 'page': 1, 'pages': 1}
    for q in ('', '   ', 'a', '+ - * " ( ) @ < > ~', '%', '_'):
        assert get(client, '/api/v1/search', q=q) == empty, q
    assert found(client, '+life -beautiful') == [library['beauty'].id]  # both words required: "-" excludes nothing
    assert found(client, '"life is what"') == [library['life'].id]
    assert found(client, 'life*) OR 1=1 --') == []


def test_search_pages_by_the_sites_page_size(client, session, make_quote):
    made = [make_quote(text=f'Wisdom number {i}').id for i in range(7)]
    set_setting(session, 'quotes_per_page', '5')
    session.commit()
    invalidate_cache()
    first = get(client, '/api/v1/search', q='wisdom')
    second = get(client, '/api/v1/search', q='wisdom', page=2)
    assert (len(first['items']), first['total'], first['pages']) == (5, 7, 2)
    assert sorted(ids(first) + ids(second)) == made
    assert second['authors'] == second['tags'] == []  # only the first page carries them
    asked = get(client, '/api/v1/search', q='wisdom', limit=3)
    assert (len(asked['items']), asked['pages']) == (3, 3)  # the page size asked for


def test_suggestions_are_the_most_quoted_authors_and_most_used_tags(client, session, make_quote):
    for _ in range(3):
        make_quote(author='Oscar Wilde', tags=['wisdom'])
    make_quote(author='Oscar Levant', tags=['wit'])
    make_quote(author='Wilhelm Busch', tags=['Wissen', 'wit'])
    session.add(Tag(name='wild and unused'))
    session.commit()

    body = get(client, '/api/v1/suggest', q='osc')
    assert [a['name'] for a in body['authors']] == ['Oscar Wilde', 'Oscar Levant'] and body['tags'] == []
    assert all(a.keys() == NAMED_KEYS for a in body['authors'])
    wi = get(client, '/api/v1/suggest', q='wi')
    assert [a['name'] for a in wi['authors']] == ['Oscar Wilde', 'Wilhelm Busch']
    assert [t['name'] for t in wi['tags']] == ['wisdom', 'wit', 'Wissen']  # in use only, most used first
    assert get(client, '/api/v1/suggest', q='wilde oscar')['authors'][0]['name'] == 'Oscar Wilde'
    assert get(client, '/api/v1/suggest', q='o') == {'authors': [], 'tags': []}
    assert get(client, '/api/v1/suggest') == {'authors': [], 'tags': []}


def test_the_sitemap_lists_ids_in_blocks(client, session, make_quote, monkeypatch):
    assert get(client, '/api/v1/sitemap') == {'quotes': 0, 'authors': 0, 'tags': 0}
    monkeypatch.setattr(routes_public, 'SITEMAP_BLOCK', 3)
    quotes = [make_quote(author=f'Author {i}', tags=[f'Tag {i}']) for i in range(7)]
    session.add(Tag(name='unused'))
    session.commit()
    invalidate_cache()
    counts = get(client, '/api/v1/sitemap')
    assert counts['quotes'] == quotes[-1].id // 3 + 1

    def listed(kind, first_id):  # from the block of the first row made here: ids only ever grow
        blocks = range(first_id // 3, counts[kind])
        return [item for block in blocks for item in get(client, f'/api/v1/sitemap/{kind}/{block}')]

    assert listed('quotes', quotes[0].id) == [q.id for q in quotes]
    assert [slug for _, slug in listed('authors', quotes[0].author_id)] == [f'author-{i}' for i in range(7)]
    assert [slug for _, slug in listed('tags', quotes[0].tags[0].id)] == [
        f'tag-{i}' for i in range(7)
    ]  # not the unused


def test_limits_are_per_visitor_and_route_with_headers_and_a_json_429(client, make_quote, same_minute):
    make_quote()
    first = client.get('/api/v1/quotes/random', headers={'X-Client-IP': '203.0.113.1'})
    assert (first.headers['X-RateLimit-Limit'], first.headers['X-RateLimit-Remaining']) == ('30', '29')
    assert 0 < int(first.headers['X-RateLimit-Reset']) <= 60
    for _ in range(29):
        assert client.get('/api/v1/quotes/random', headers={'X-Client-IP': '203.0.113.1'}).status_code == 200

    refused = client.get('/api/v1/quotes/random', headers={'X-Client-IP': '203.0.113.1'})
    assert (refused.status_code, refused.json()) == (429, {'error': 'rate_limited'})
    assert refused.headers['X-RateLimit-Remaining'] == '0'
    assert refused.headers['Retry-After'] == refused.headers['X-RateLimit-Reset']

    assert (
        client.get('/api/v1/quotes/random', headers={'X-Client-IP': '203.0.113.2'}).status_code == 200
    )  # another visitor
    assert client.get('/api/v1/quotes', headers={'X-Client-IP': '203.0.113.1'}).status_code == 200  # another route
    assert 'X-RateLimit-Limit' not in client.get('/health').headers
    assert 'X-RateLimit-Limit' not in client.get('/api/v1/site').headers


def test_pages_the_site_renders_are_only_limited_where_they_search(client, make_quote, same_minute):
    make_quote(text='Rendered for a page.')
    page = {'X-Client-IP': '203.0.113.5', 'X-Site-Page': '1'}
    assert {client.get('/api/v1/quotes/random', headers=page).status_code for _ in range(40)} == {200}
    assert 'X-RateLimit-Limit' not in client.get('/api/v1/quotes', headers=page).headers
    searches = [client.get('/api/v1/search?q=rendered', headers=page).status_code for _ in range(31)]
    assert searches == [200] * 30 + [429]  # a visitor's searches are counted, page or program
    assert client.get('/api/v1/quotes/random', headers={'X-Client-IP': '203.0.113.5'}).status_code == 200


def test_requests_are_served_side_by_side(client, make_quote):
    """Sync endpoints on a thread pool: the cache, the limiter and the sessions are shared by threads."""
    made = [make_quote(text=f'Parallel wisdom {i}', tags=['parallel']).id for i in range(10)]

    def visit(n):
        headers = {'X-Client-IP': f'198.51.100.{n}'}
        return (
            sorted(ids(client.get('/api/v1/quotes', headers=headers).json())),
            client.get('/api/v1/site', headers=headers).json()['totals']['quotes'],
            client.get('/api/v1/search?q=parallel', headers=headers).json()['total'],
            client.get('/api/v1/quotes/random', headers=headers).json()['id'] in made,
        )

    with ThreadPoolExecutor(16) as pool:
        results = list(pool.map(visit, range(48)))
    assert results == [(made, 10, 10, True)] * 48


def test_the_api_describes_itself(client):
    spec = get(client, '/api/v1/openapi.json')
    paths = spec['paths']
    assert {
        '/api/v1/quotes',
        '/api/v1/quotes/{quote_id}',
        '/api/v1/search',
        '/api/v1/suggest',
        '/health',
    } <= paths.keys()
    assert paths['/api/v1/quotes']['get']['responses']['200']['content']['application/json']['schema'] == {
        '$ref': '#/components/schemas/QuoteList'
    }
    assert client.get('/docs').status_code == 404  # no Swagger UI: it loads scripts from a CDN
