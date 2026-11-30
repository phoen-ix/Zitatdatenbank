import { addQuotes, apiGet, expect, test, uid } from './support';

/* The public JSON API, as an outside program reads it through the site, and the health check,
 * against the real MariaDB (FULLTEXT search). Reading is limited per address and minute: this file
 * stays far below (apiGet waits a 429 out); limits.spec.ts runs one route into its limit. */

const QUOTE = ['author', 'citation', 'id', 'language', 'source', 'tags', 'text'];

test('GET /health reports the database', async ({ request }) => {
  const res = await request.get('/health');
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ status: 'ok', checks: { database: 'ok' } });
});

test('GET /api/v1/quotes/random returns one quote, with rate-limit headers and no CSP', async ({ request }) => {
  const res = await apiGet(request, '/api/v1/quotes/random');
  expect(res.status()).toBe(200);
  const q = await res.json();
  expect(Object.keys(q).sort()).toEqual(QUOTE);
  expect(q.text).not.toBe('');
  expect(res.headers()['x-ratelimit-limit']).toBe('30');
  expect(Number(res.headers()['x-ratelimit-remaining'])).toBeLessThan(30);
  expect(res.headers()['content-security-policy']).toBeUndefined();
  expect(res.headers()['x-content-type-options']).toBe('nosniff');
  const german = await (await apiGet(request, '/api/v1/quotes/random', { language: 'de' })).json();
  expect(german.language).toBe('de');
});

test('GET /api/v1/quotes filters by author, tag and language, pages by cursor, and caps the page size', async ({
  request,
}) => {
  const w = uid();
  const ids = await addQuotes([
    { text: `Api one ${w}`, author: `Api ${w}`, tags: `api-${w}, second-${w}` },
    { text: `Api two ${uid()}`, author: `Api ${w}`, tags: `api-${w}`, language: 'en' },
    { text: `Api three ${uid()}`, author: `Api ${w}` },
  ]);
  const get = async (url: string, params: Record<string, string> = {}) => {
    const res = await apiGet(request, url, params);
    expect(res.status(), url).toBe(200);
    return res.json();
  };
  const one = await get(`/api/v1/quotes/${ids[0]}`);
  const author = String(one.author.id);
  const tag = String(one.tags.find((t: { name: string }) => t.name === `api-${w}`).id);

  const byAuthor = await get('/api/v1/quotes', { author });
  expect(byAuthor.items.map((q: { id: number }) => q.id)).toEqual([...ids].reverse()); // newest first
  expect(byAuthor).toMatchObject({ total: 3, next: null, prev: null });
  expect(byAuthor.items[2]).toEqual({
    id: ids[0],
    text: `Api one ${w}`,
    language: 'de',
    source: null,
    citation: null,
    author: { id: one.author.id, name: `Api ${w}`, quote_count: 3, slug: `api-${w}` },
    tags: [
      { id: Number(tag), name: `api-${w}`, quote_count: 2, slug: `api-${w}` },
      { id: expect.any(Number), name: `second-${w}`, quote_count: 1, slug: `second-${w}` },
    ],
  });
  expect((await get('/api/v1/quotes', { tag })).items).toHaveLength(2);
  expect((await get('/api/v1/quotes', { author, language: 'en' })).items.map((q: { id: number }) => q.id)).toEqual([
    ids[1],
  ]);
  expect((await get('/api/v1/quotes', { author, sort: 'oldest' })).items.map((q: { id: number }) => q.id)).toEqual(ids);

  const first = await get('/api/v1/quotes', { author, limit: '2' });
  expect(first.items.map((q: { id: number }) => q.id)).toEqual([ids[2], ids[1]]);
  const second = await get('/api/v1/quotes', { author, limit: '2', after: String(first.next) });
  expect(second.items.map((q: { id: number }) => q.id)).toEqual([ids[0]]);
  expect(second.next).toBeNull();
  const back = await get('/api/v1/quotes', { author, limit: '2', before: String(second.prev) });
  expect(back.items.map((q: { id: number }) => q.id)).toEqual([ids[2], ids[1]]);

  expect(
    (await get('/api/v1/quotes', { ids: `${ids[2]},${ids[0]},999999999` })).items.map((q: { id: number }) => q.id),
  ).toEqual([ids[2], ids[0]]);
  expect((await request.get('/api/v1/quotes', { params: { limit: '500' } })).status()).toBe(422);
});

test('GET /api/v1/search finds by the words of a text, marks them, and names matching authors and tags', async ({
  request,
}) => {
  const w = uid();
  const [id] = await addQuotes([{ text: `Findable ${w} wisdom`, author: `Writer ${w}`, tags: `topic-${w}` }]);
  const res = await apiGet(request, '/api/v1/search', { q: `findable ${w}` });
  expect(res.status()).toBe(200);
  expect(res.headers()['x-ratelimit-limit']).toBe('30');
  const found = await res.json();
  expect(found).toMatchObject({ total: 1, page: 1, pages: 1 });
  expect(found.items[0]).toMatchObject({ id, segments: ['', 'Findable', ' ', w, ' wisdom'] });
  const byName = await (await apiGet(request, '/api/v1/search', { q: w })).json();
  expect(byName.authors.map((a: { name: string }) => a.name)).toEqual([`Writer ${w}`]);
  expect(byName.tags.map((t: { name: string }) => t.name)).toEqual([`topic-${w}`]);
  const suggested = await (await apiGet(request, '/api/v1/suggest', { q: `writer ${w.slice(0, 6)}` })).json();
  expect(suggested.authors.map((a: { name: string }) => a.name)).toContain(`Writer ${w}`);
});

test('GET /api/v1/quotes/<id> returns the quote; unknown ids and routes are JSON 404s; the admin API is not here', async ({
  request,
}) => {
  const w = uid();
  const [id, other] = await addQuotes([
    { text: `Single ${w}`, author: `One ${w}` },
    { text: `Second ${w}`, author: `One ${w}` },
  ]);
  const res = await apiGet(request, `/api/v1/quotes/${id}`);
  expect(res.status()).toBe(200);
  const quote = await res.json();
  expect(quote).toMatchObject({
    id,
    text: `Single ${w}`,
    language: 'de',
    tags: [],
    author: { name: `One ${w}`, quote_count: 2 },
  });
  expect(quote.related.map((q: { id: number }) => q.id)).toEqual([other]);
  expect(res.headers()['x-ratelimit-limit']).toBe('120');

  const missing = await apiGet(request, '/api/v1/quotes/999999999');
  expect(missing.status()).toBe(404);
  expect(await missing.json()).toEqual({ error: 'not_found' });
  const unknown = await request.get('/api/v1/nothing-here');
  expect(unknown.status()).toBe(404);
  expect(await unknown.json()).toEqual({ error: 'not_found' });

  for (const path of ['/api/v1/admin/backups', '/api/v1/admin/settings', '/api/v1/auth/me', '/api/v2/quotes']) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
  expect((await request.post('/api/v1/auth/login', { data: { username: 'admin', password: 'x' } })).status()).toBe(405);
  const described = await (await request.get('/api/v1/openapi.json')).json();
  expect(Object.keys(described.paths).filter((p) => /\/(admin|auth)(\/|$)/.test(p))).toEqual([]);
  expect(Object.keys(described.paths)).toContain('/api/v1/quotes/{quote_id}');
});
