import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import type { APIRequestContext, Browser } from '@playwright/test';

import { addQuotes, ADMIN_STATE, expect, heading, inApi, login, newAdmin, test, uid } from './support';

/* Everything under /admin, asked for by someone who is not signed in: every page, every form action
 * and every endpoint found in web/src/routes/admin, the way a browser sends it and the way the
 * page's own scripts send it. Each answer is the way to the login page, and the site is afterwards
 * as it was. The API refuses again on its own (backend/tests/test_routes_refuse_guests.py); this is
 * the site in front of it. Project `global`: alone, so "as it was" can be compared. */

const ADMIN = path.join(import.meta.dirname, '../../web/src/routes/admin');
const BACKUP = 'zitate_backup_2003_03_03_00-00-00.tar.gz';
const CSV = {
  name: 'guest.csv',
  mimeType: 'text/csv',
  buffer: Buffer.from('quote,author,category\nGuest was here,,\n'),
};

interface Target {
  method: string;
  /** The route as SvelteKit names it, with `?/action` for a named form action. */
  route: string;
}

/** What the routes folder holds: pages (GET), form actions (POST) and endpoints (their verbs). */
function targets(): Target[] {
  const found: Target[] = [];
  for (const file of readdirSync(ADMIN, { recursive: true, encoding: 'utf8' }).sort()) {
    const route = path.posix.join('/admin', path.dirname(file));
    const src = () => readFileSync(path.join(ADMIN, file), 'utf8');
    if (path.basename(file) === '+page.svelte') found.push({ method: 'GET', route });
    if (path.basename(file) === '+page.server.ts') {
      const actions = src().split('export const actions')[1] ?? '';
      for (const [, name] of actions.matchAll(/(?:^ {2}|\{ )(\w+): (?:async )?\(event\)/gm)) {
        found.push({ method: 'POST', route: name === 'default' ? route : `${route}?/${name}` });
      }
    }
    if (path.basename(file) === '+server.ts') {
      for (const [, verb] of src().matchAll(/^export const (GET|POST|PUT|PATCH|DELETE)\b/gm))
        found.push({ method: verb!, route });
    }
  }
  return found;
}

let quote: number;
let tag: number;
let other: string;

/** What each form would send if its sender were the admin: fields that would change the site. */
const fields = (): Record<string, Record<string, string | typeof CSV>> => ({
  '/admin/backup?/create': {},
  '/admin/backup?/delete': { file: BACKUP },
  '/admin/backup?/restore': { file: BACKUP },
  '/admin/import': { file: CSV, language: 'de' },
  '/admin/quotes?/bulk': { ids: String(quote), bulk: 'delete' },
  '/admin/quotes?/delete': { id: String(quote) },
  '/admin/quotes/[id]/edit': { text: 'Guest was here', language: 'de' },
  '/admin/quotes/add': { text: 'Guest was here', language: 'de' },
  '/admin/settings': { site_name: 'Guest was here', quotes_per_page: '7' },
  '/admin/settings/themes?/reset': {},
  '/admin/settings/themes?/save': { theme_name: 'dunkel' },
  '/admin/tags?/add': { name: `guest-was-here-${uid()}` },
  '/admin/tags?/delete': { id: String(tag) },
  '/admin/tags/[id]?/merge': { into: other },
  '/admin/tags/[id]?/rename': { name: `guest-was-here-${uid()}` },
});

const address = (route: string): string =>
  route.replace('[id]', String(route.startsWith('/admin/tags') ? tag : quote)).replace('[file]', BACKUP);

test.beforeAll(async ({ request }) => {
  const w = uid();
  other = `other-${w}`;
  [quote] = await addQuotes([{ text: `Guarded ${w}`, author: `Guard ${w}`, tags: `guarded-${w}, ${other}` }]);
  const body = (await (await request.get(`/api/v1/quotes/${quote}`)).json()) as {
    tags: { id: number; name: string }[];
  };
  tag = body.tags.find((t) => t.name === `guarded-${w}`)!.id;
  inApi(['sh', '-c', `echo not-a-tarball > /backups/${BACKUP}`]);
});

test.afterAll(() => {
  inApi(['rm', '-f', `/backups/${BACKUP}`]);
});

test('the walk finds every page, form action and endpoint of the admin area, and knows what each form sends', () => {
  const found = targets();
  const count = (method: string, action: boolean) =>
    found.filter((t) => t.method === method && t.route.includes('?/') === action).length;
  expect(found.filter((t) => t.method === 'GET').length).toBeGreaterThanOrEqual(12); // 10 pages, 2 downloads
  expect(count('POST', true) + count('POST', false)).toBeGreaterThanOrEqual(15);
  expect(
    found
      .filter((t) => t.method === 'POST')
      .map((t) => t.route)
      .sort(),
  ).toEqual(Object.keys(fields()).sort());
});

/** The session cookie as a browser would hold it. */
const cookie = (value: string) => ({
  cookies: [
    {
      name: 'session',
      value,
      domain: 'localhost',
      path: '/',
      expires: -1,
      httpOnly: true,
      secure: false,
      sameSite: 'Lax' as const,
    },
  ],
  origins: [],
});

/** A session of an admin of its own, signed in through the form; `after` is done in that browser before its cookie is taken away. */
async function sessionOf(browser: Browser, baseURL: string, after?: 'signs out'): Promise<string> {
  const ctx = await browser.newContext({ baseURL });
  const page = await ctx.newPage();
  await login(page, '/login', newAdmin());
  await heading(page, 'Admin-Dashboard');
  const token = (await ctx.cookies()).find((c) => c.name === 'session')!.value;
  if (after) {
    await page.getByRole('button', { name: 'Abmelden' }).click();
    await expect(page.getByRole('link', { name: 'Anmelden' })).toBeVisible();
  }
  await ctx.close();
  return token;
}

const KINDS: Record<string, (browser: Browser, baseURL: string) => Promise<ReturnType<typeof cookie> | undefined>> = {
  'a guest': () => Promise.resolve(undefined),
  'a made-up session': () => Promise.resolve(cookie('1.1.9999999999.0123456789abcdef')),
  'a session that has signed out': async (browser, baseURL) => cookie(await sessionOf(browser, baseURL, 'signs out')),
  // The token names its admin first: another number under the same signature.
  'a session whose token was changed': async (browser, baseURL) =>
    cookie((await sessionOf(browser, baseURL)).replace(/^\d+/, (id) => String(Number(id) + 1))),
};

for (const [kind, session] of Object.entries(KINDS)) {
  test(`${kind} is sent to the login page by every page, form action and endpoint under /admin, and changes nothing`, async ({
    browser,
    baseURL,
    playwright,
    request,
  }) => {
    const snapshot = async () => ({
      site: await (await request.get('/api/v1/site')).json(),
      quote: await (await request.get(`/api/v1/quotes/${quote}`)).json(),
      tag: await (await request.get(`/api/v1/tags/${tag}`)).json(),
      backups: inApi(['ls', '/backups']),
    });
    const before = await snapshot();
    expect(before.backups).toContain(BACKUP);

    const origin = new URL(baseURL!).origin;
    const who: APIRequestContext = await playwright.request.newContext({
      baseURL,
      storageState: await session(browser, baseURL!),
      extraHTTPHeaders: { origin },
    });
    const toLogin = /^\/login\?next=%2Fadmin/;
    for (const { method, route } of targets()) {
      const url = address(route);
      const sent = method === 'POST' ? fields()[route] : undefined;
      const body = sent && (route === '/admin/import' ? { multipart: sent } : { form: sent as Record<string, string> });

      // As a browser sends it: a page that is opened, a form that is posted.
      const plain = await who.fetch(url, { method, headers: { accept: 'text/html' }, maxRedirects: 0, ...body });
      expect(plain.status(), `${method} ${url}`).toBe(303);
      expect(plain.headers().location, `${method} ${url}`).toMatch(toLogin);

      // As the page's own scripts send it: the data of a page, a form sent in the background.
      if (method === 'GET' && !url.endsWith('download') && !url.endsWith('.csv')) {
        const data = await who.get(`${url}/__data.json`, { maxRedirects: 0 });
        expect(await data.json(), `data of ${url}`).toEqual({
          type: 'redirect',
          status: 303,
          location: expect.stringMatching(toLogin),
        });
      }
      if (method === 'POST') {
        const scripted = await who.fetch(url, {
          method,
          headers: { accept: 'application/json', 'x-sveltekit-action': 'true' },
          maxRedirects: 0,
          ...body,
        });
        expect(await scripted.json(), `scripted ${url}`).toEqual({
          type: 'redirect',
          status: 303,
          location: expect.stringMatching(toLogin),
        });
      }
    }
    await who.dispose();
    expect(await snapshot()).toEqual(before);
  });
}

test('the same forms, sent by the admin, do change the site: the walk sends what the forms send', async ({
  baseURL,
  playwright,
  request,
}) => {
  // One of them stands for all: if this field set were wrong, "changes nothing" above would prove nothing.
  const w = uid();
  const [mine] = await addQuotes([{ text: `Mine ${w}` }]);
  const admin = await playwright.request.newContext({
    baseURL,
    storageState: ADMIN_STATE,
    extraHTTPHeaders: { origin: new URL(baseURL!).origin },
  });
  const res = await admin.post('/admin/quotes?/delete', {
    form: { id: String(mine) },
    headers: { accept: 'text/html' },
    maxRedirects: 0,
  });
  expect(res.status()).toBe(303);
  expect(res.headers().location).toBe('/admin/quotes');
  expect((await request.get(`/api/v1/quotes/${mine}`)).status()).toBe(404);
  await admin.dispose();
});
