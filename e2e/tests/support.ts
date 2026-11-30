import { execFileSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import path from 'node:path';

import {
  expect,
  test as base,
  type APIRequestContext,
  type APIResponse,
  type BrowserContext,
  type Page,
} from '@playwright/test';

import { ADMIN_PASSWORD, ADMIN_USERNAME, API_CONTAINER, API_URL, DB_CONTAINER } from '../docs/seed';

export { expect, ADMIN_PASSWORD, ADMIN_USERNAME, DB_CONTAINER };

/** The admin's signed-in browser state, written by auth.setup.ts. */
export const ADMIN_STATE = path.join(import.meta.dirname, '../.auth/admin.json');

/** A word only this test uses: letters and digits, so MariaDB's FULLTEXT index finds it. */
export const uid = (): string => `zq${Date.now().toString(36)}${randomInt(36 ** 5).toString(36)}`;

export const RATE_LIMITED = /Zu viele Anfragen|Too many requests/;

/** Every page of a test is watched: an uncaught error, a console error (CSP
 * violations land there), a 5xx response or a failed subresource fails the
 * test. The console's "Failed to load resource" lines are the responses. */
export function watch(context: BrowserContext, problems: string[]): void {
  const page = (p: Page) => {
    p.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    p.on('console', (m) => {
      if (m.type() === 'error' && !m.text().startsWith('Failed to load resource'))
        problems.push(`console: ${m.text()}`);
    });
    p.on('response', (r) => {
      // 4xx only for what a page loads itself (CSS, JS, fonts, icons): a test may well ask for a 404 page.
      if (
        r.status() >= 500 ||
        (r.status() >= 400 && !['document', 'fetch', 'xhr'].includes(r.request().resourceType()))
      )
        problems.push(`HTTP ${r.status()} ${r.url()}`);
    });
  };
  context.pages().forEach(page);
  context.on('page', page);
}

export const test = base.extend<{ problems: string[]; adminPage: Page }>({
  problems: [
    async ({ context }, use) => {
      const problems: string[] = [];
      watch(context, problems);
      await use(problems);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
  /** A second, signed-in browser next to the test's guest `page`. */
  adminPage: async ({ browser, baseURL, problems }, use) => {
    const ctx = await browser.newContext({ baseURL, storageState: ADMIN_STATE });
    watch(ctx, problems);
    await use(await ctx.newPage());
    await ctx.close();
  },
});

/** Sign in on the login page `page` is about to open (`url`, or a protected page that redirects there). */
export async function login(
  page: Page,
  url = '/login',
  username = ADMIN_USERNAME,
  password = ADMIN_PASSWORD,
): Promise<void> {
  await page.goto(url);
  await page.getByLabel('Benutzername').fill(username);
  await page.getByLabel('Passwort').fill(password);
  await page.getByRole('button', { name: 'Anmelden' }).click();
}

/** `python -m cli create-admin` in the stack, as the operator runs it: a new admin, or a new password for one. */
export function createAdmin(username: string, password: string): void {
  inApi(['python', '-m', 'cli', 'create-admin', '--username', username, '--password', password]);
}

/** An admin of the test's own, for a test that signs out: a sign-out ends every session of that admin
 * (owner decision X2), and the stored one (ADMIN_STATE) is every other test's. Password: ADMIN_PASSWORD. */
export function newAdmin(): string {
  const username = `admin-${uid()}`;
  createAdmin(username, ADMIN_PASSWORD);
  return username;
}

export interface NewQuote {
  text: string;
  author?: string;
  /** Comma-separated, as the admin types them. */
  tags?: string;
  language?: 'de' | 'en';
  /** Where it is written: work, page. */
  citation?: string;
}

let token: Promise<string> | undefined;

/** A call to the admin API (published on localhost for this suite only) as the stack's admin, the
 * way the site's own server makes it. Background for a test, never the act it is about. */
async function adminApi(method: string, path: string, body?: unknown): Promise<Response> {
  token ??= fetch(`${API_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: ADMIN_USERNAME, password: ADMIN_PASSWORD }),
  }).then(async (res) => ((await res.json()) as { token: string }).token);
  const res = await fetch(`${API_URL}/api/v1/admin${path}`, {
    method,
    headers: { authorization: `Bearer ${await token}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path}: HTTP ${res.status} ${await res.text()}`);
  return res;
}

/** Adds quotes; returns their ids, one per quote (for a literal list a tuple: `const [id] = …` is a number). */
export async function addQuotes<const T extends readonly NewQuote[]>(
  quotes: T,
): Promise<{ -readonly [K in keyof T]: number }> {
  const ids: number[] = [];
  for (const q of quotes) {
    const tags = (q.tags ?? '')
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean);
    const quote = {
      text: q.text,
      author: q.author ?? '',
      citation: q.citation ?? '',
      language: q.language ?? 'de',
      tags,
    };
    const res = await adminApi('POST', '/quotes', quote);
    ids.push(((await res.json()) as { id: number }).id);
  }
  return ids as { -readonly [K in keyof T]: number };
}

/** Makes `name` the site's theme, with its own colours and effects (site-wide: project `global` only). */
export async function setTheme(name: string): Promise<void> {
  await adminApi('PUT', '/theme', { name });
}

/** GET a rate-limited API route (per IP and minute), waiting a 429 out like a polite client. */
export async function apiGet(
  request: APIRequestContext,
  url: string,
  params?: Record<string, string>,
): Promise<APIResponse> {
  let res!: APIResponse;
  await expect(async () => {
    res = await request.get(url, { params });
    expect(res.status()).not.toBe(429);
  }).toPass({ intervals: [5_000], timeout: 90_000 });
  return res;
}

/** The site takes 30 searches a minute from one address, and every browser of a run shares one. A visitor
 * who is told "too many requests" waits a moment and reloads: so does this, until the search page is there. */
export async function searchAnswered(page: Page): Promise<void> {
  const title = page.locator('main h1');
  await expect(async () => {
    if ((await title.innerText()).trim() === '429') await page.reload();
    expect((await title.innerText()).trim()).not.toBe('429');
  }).toPass({ intervals: [5_000], timeout: 100_000 });
}

/** A search typed into the site's search field, from the page `page` is on. */
export async function searchSite(page: Page, q: string): Promise<void> {
  const box = page.getByRole('searchbox').first();
  await box.fill(q);
  await box.press('Enter');
  // this search's page, not the one it was typed on
  await expect(page).toHaveURL((url) => url.pathname === '/search' && url.searchParams.get('q') === q);
  await searchAnswered(page);
}

/** The URLs `page` POSTs to from now on: a dismissed confirm must leave it empty. */
export function postsOf(page: Page): string[] {
  const posted: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST') posted.push(r.url());
  });
  return posted;
}

export const heading = (page: Page, name: string | RegExp) =>
  expect(page.getByRole('heading', { name }).first()).toBeVisible();

export const toast = (page: Page) => page.locator('#toastContainer');

/** The theme page of the settings. */
export async function themesTab(page: Page): Promise<void> {
  await page.goto('/admin/settings/themes');
  await expect(page.getByRole('heading', { name: 'Thema auswählen' })).toBeVisible();
}

export async function saveTheme(page: Page): Promise<void> {
  await page.locator('#themeForm').getByRole('button', { name: 'Speichern' }).click();
  await expect(toast(page)).toContainText('Einstellungen gespeichert.');
}

/** A command in the api container, as the operator runs one (`input`: its stdin); what it printed. */
export function inApi(command: string[], input?: Buffer): string {
  return execFileSync('docker', ['exec', '-i', API_CONTAINER, ...command], { input }).toString();
}

export const css = (page: Page, selector: string, prop: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el, prop) => getComputedStyle(el).getPropertyValue(prop), prop);

/* The app's own markup, named once: a new UI changes these lines, not the specs. */
export const main = (page: Page) => page.locator('.main-content');
/** The quotes shown on a list page. */
export const cards = (page: Page) => page.locator('.main-content .quote');
export const row = (page: Page, text: string | RegExp) => page.locator('tbody tr', { hasText: text });
/** The tags of the quotes on the page. */
export const badges = (page: Page) => page.locator('.quote a.tag');
export const pageNav = (page: Page) => page.getByRole('navigation', { name: 'Seitennavigation' });
/** The home page's random quote (the quote of the day is another card above it). */
export const randomQuote = (page: Page) => page.getByRole('region', { name: 'Zufallszitat' });
/** A total on the home page ("Zitate gesamt", "Autoren", "Tags"). */
export const total = async (page: Page, label: string): Promise<number> =>
  Number((await page.locator('.stat', { hasText: label }).locator('dd').innerText()).replace(/\D/g, ''));
/** The numbers of the quotes on a list page, top to bottom. */
export const quoteIds = async (page: Page): Promise<number[]> =>
  (
    await cards(page)
      .getByRole('link', { name: 'Zitatdetails' })
      .evaluateAll((links) => links.map((a) => a.getAttribute('href')!))
  ).map((href) => Number(href.split('/').pop()));
