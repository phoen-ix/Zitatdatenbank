import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test, type Browser, type BrowserContext, type Page, type TestInfo } from '@playwright/test';

import {
  ADMIN_PASSWORD,
  ADMIN_USERNAME,
  BACKUP_NAME,
  apiQuotes,
  backdateBackups,
  seedQuotes,
  type ApiQuote,
} from './seed';

/* The docs tour: one screenshot per screen (docs/screenshots/README.md is the
 * gallery) of the demo database in ./seed.ts, English UI plus a German hero.
 * Run it through scripts/docs-screenshots.sh.
 *
 * It is ALSO a render check: every test asserts something page-specific
 * before it shoots, and a page that throws fails the test.
 *
 * Determinism: the home page's quote of the day and random quote come from the
 * docs stack's seeded server (e2e/docs/uvicorn_seed.py): the home-page visits
 * below show the quotes the seed was picked for. Keep their order, and add no
 * visit of the home page before them (each one draws from the generator). The
 * animated themes type their quotes with setTimeout and place particles with
 * Math.random: every page runs on Playwright's clock (fast-forwarded before
 * the shot) and a seeded Math.random. */

const OUT = path.resolve(
  process.env.DOCS_SCREENSHOT_DIR ?? fileURLToPath(new URL('../../docs/screenshots', import.meta.url)),
);
mkdirSync(OUT, { recursive: true });

const FIXED_TIME = new Date('2026-06-15T10:00:00+02:00');
const THEMES = [
  'klassisch',
  'modern',
  'dunkel',
  'wald',
  'ozean',
  'hacker',
  'typewriter',
  'neon',
  'pergament',
  'vaporwave',
  'aurora',
  'unterwasser',
  'kosmos',
  'feuer',
];

let guest: BrowserContext;
let guestDe: BrowserContext;
let admin: BrowserContext;
let pageErrors: Error[] = [];
const opened: Page[] = [];
let wilde: ApiQuote;
let twain: ApiQuote;
let humor: ApiQuote['tags'][number];
let another: ApiQuote;
// The random quotes the seeded server (uvicorn_seed.py) hands the three home-page shots.
const HERO = {
  de: 'Abschiedsworte müssen kurz sein wie Liebeserklärungen.',
  en: 'no use going back to yesterday',
  phone: 'There is nothing I would not do for those who are really my friends.',
};

test.beforeAll(async ({ browser }, info) => {
  const baseURL = info.project.use.baseURL!;
  await seedQuotes();
  const english = await apiQuotes({ language: 'en', limit: '100' }); // the fixtures: 59 English quotes
  wilde = english.find((q) => q.text.startsWith('To live is the rarest thing'))!;
  twain = english.find((q) => q.text.startsWith('Good friends, good books'))!;
  humor = english.flatMap((q) => q.tags).find((tag) => tag.name === 'humor')!;
  another = english.find((q) => q.author?.name === 'Jane Austen')!;

  guestDe = await newContext(browser, info.project.use, undefined, 'de-AT'); // a German browser: the site answers in German
  guest = await newContext(browser, info.project.use);
  admin = await newContext(browser, info.project.use);
  for (const ctx of [guest, admin]) {
    const page = await ctx.newPage();
    await page.goto('/set-lang/en');
    await expect(page.getByRole('link', { name: 'Browse', exact: true })).toBeVisible();
    await page.close();
  }
  const page = await admin.newPage();
  await page.goto('/login');
  await page.getByLabel('Username').fill(ADMIN_USERNAME);
  await page.getByLabel('Password').fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Login', exact: true }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.close();
});

test.afterAll(async () => {
  await setTheme('klassisch');
  for (const ctx of [guest, guestDe, admin]) await ctx.close();
});

test.beforeEach(() => {
  pageErrors = [];
});

test.afterEach(async () => {
  for (const p of opened.splice(0)) await p.close();
  expect(pageErrors.map((e) => e.message)).toEqual([]);
});

async function newContext(
  browser: Browser,
  u: TestInfo['project']['use'],
  viewport = u.viewport,
  locale = u.locale,
): Promise<BrowserContext> {
  const ctx = await browser.newContext({
    baseURL: u.baseURL,
    viewport,
    deviceScaleFactor: u.deviceScaleFactor,
    locale,
    timezoneId: u.timezoneId,
    userAgent: u.userAgent,
    ...u.contextOptions,
  });
  // Seeded Math.random (mulberry32) for the particle themes.
  await ctx.addInitScript(() => {
    let s = 20260615;
    Math.random = () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  });
  // The clock is the context's; every page shares it.
  await ctx.clock.install({ time: FIXED_TIME });
  return ctx;
}

/** A page in that context. */
async function open(ctx: BrowserContext, url: string): Promise<Page> {
  const page = await ctx.newPage();
  opened.push(page);
  page.on('pageerror', (e) => pageErrors.push(e));
  await page.goto(url);
  return page;
}

/** `clipAbove`: the page from the top down to just above that element.
 * `fit`: the viewport down to just above the first of these elements that the
 * viewport's bottom edge cuts. `fullPage` stops at 2400 CSS px. `clipX`: only that element's width (+8 px
 * each side) - keeps the gradient-heavy theme shots under 400 KB. */
async function shoot(
  page: Page,
  name: string,
  opts: { fullPage?: boolean; clipAbove?: string; fit?: string; clipX?: string } = {},
): Promise<void> {
  // Finishes the typing animation and lets toasts time out.
  await page.clock.runFor(60_000);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('.toast')).toHaveCount(0);
  await expect(page.locator('.typing-cursor:visible')).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.mouse.move(0, 0);
  const width = page.viewportSize()!.width;
  let clip: { x: number; y: number; width: number; height: number } | undefined;
  if (opts.clipAbove) {
    const box = await page.locator(opts.clipAbove).first().boundingBox();
    if (!box) throw new Error(`[docs] ${opts.clipAbove} is not on the page`);
    clip = { x: 0, y: 0, width, height: Math.min(2400, Math.floor(box.y) - 8) };
  } else if (opts.fit) {
    const vh = page.viewportSize()!.height;
    const tops = await page.locator(opts.fit).evaluateAll(
      (els, vh) =>
        els
          .map((e) => e.getBoundingClientRect())
          .filter((r) => r.bottom > vh)
          .map((r) => r.top),
      vh,
    );
    clip = { x: 0, y: 0, width, height: Math.floor(Math.min(vh, ...tops)) };
  } else if (opts.fullPage) {
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    clip = { x: 0, y: 0, width, height: Math.min(2400, height) };
  }
  if (clip && opts.clipX) {
    const box = await page.locator(opts.clipX).first().boundingBox();
    if (!box) throw new Error(`[docs] ${opts.clipX} is not on the page`);
    clip.x = Math.max(0, Math.floor(box.x) - 8);
    clip.width = Math.min(width - clip.x, Math.ceil(box.width) + 16);
  }
  await page.screenshot({
    path: path.join(OUT, `${name}.png`),
    animations: 'disabled',
    caret: 'hide',
    fullPage: Boolean(clip),
    clip,
  });
}

const heading = (page: Page, name: string | RegExp) =>
  expect(page.getByRole('heading', { name }).first()).toBeVisible();

/* --- public pages ------------------------------------------------------- */

const FOOTER = '.site-footer';
const randomQuote = (page: Page, name: string) => page.getByRole('region', { name }).locator('.quote-text');

test('home (German hero)', async () => {
  const page = await open(guestDe, '/');
  await expect(page.getByRole('heading', { name: 'Zitat des Tages' })).toBeVisible();
  await expect(randomQuote(page, 'Zufallszitat')).toContainText(HERO.de);
  await shoot(page, 'public-home.de');
});

test('home', async () => {
  const page = await open(guest, '/');
  await expect(page.getByRole('heading', { name: 'Quote of the day' })).toBeVisible();
  await expect(randomQuote(page, 'Random Quote')).toContainText(HERO.en);
  await shoot(page, 'public-home', { fullPage: true });
});

test('home on a phone', async ({ browser }, info) => {
  const ctx = await newContext(browser, info.project.use, { width: 390, height: 844 });
  try {
    const page = await open(ctx, '/set-lang/en');
    await expect(page.getByRole('link', { name: 'Favourites', exact: true })).toBeAttached(); // the sections are a row to swipe
    await expect(randomQuote(page, 'Random Quote')).toContainText(HERO.phone);
    await shoot(page, 'public-home.mobile', { fullPage: true });
  } finally {
    await ctx.close();
  }
});

test('browse', async () => {
  const page = await open(guest, '/browse');
  await heading(page, 'Browse Quotes');
  await expect(page.locator('.quote-text').first()).toBeVisible();
  await shoot(page, 'public-browse', { fit: '.quote' });
});

test('a tag', async () => {
  const page = await open(guest, `/tags/${humor.id}-${humor.slug}`);
  await heading(page, 'Tag: humor');
  await expect(page.locator('.quote-text').first()).toBeVisible();
  await shoot(page, 'public-tag', { fit: '.quote' });
});

test('an author', async () => {
  const page = await open(guest, `/authors/${wilde.author!.id}-${wilde.author!.slug}`);
  await heading(page, 'Author: Oscar Wilde');
  await shoot(page, 'public-author', { fit: '.quote' });
});

test('authors', async () => {
  const page = await open(guest, '/authors');
  await heading(page, /All Authors/);
  await expect(page.getByRole('link', { name: /Johann Wolfgang von Goethe/ })).toBeVisible();
  await shoot(page, 'public-authors');
});

test('tags', async () => {
  const page = await open(guest, '/tags');
  await heading(page, /All Tags/);
  await expect(page.getByRole('link', { name: /inspirational/ }).first()).toBeVisible();
  await shoot(page, 'public-tags');
});

test('search', async () => {
  const page = await open(guest, '/search?q=life');
  await heading(page, /Search results for/);
  await expect(page.locator('.quote-text mark').first()).toBeVisible(); // the hits are marked
  await shoot(page, 'public-search', { fit: '.quote' });
});

test('search suggestions', async () => {
  const page = await open(guest, '/browse');
  await page.getByRole('searchbox').pressSequentially('osc');
  await page.clock.runFor(1_000); // the pause after the last key
  await expect(page.getByRole('link', { name: /Oscar Wilde/ }).first()).toBeVisible();
  await page.screenshot({
    path: path.join(OUT, 'public-search-suggest.png'),
    animations: 'disabled',
    caret: 'hide',
    clip: { x: 0, y: 0, width: 1280, height: 420 },
  });
});

test('search without results', async () => {
  const page = await open(guest, '/search?q=xylophone');
  await expect(page.getByText('No results found.')).toBeVisible();
  await shoot(page, 'public-search-empty', { clipAbove: FOOTER });
});

test('quote detail', async () => {
  const page = await open(guest, `/quote/${wilde.id}`);
  await heading(page, 'More quotes by Oscar Wilde');
  await shoot(page, 'public-quote', { clipAbove: FOOTER });
});

test('saved quotes', async () => {
  for (const quote of [twain, another]) {
    // not the quote of the theme gallery: that one stays un-saved
    const page = await open(guest, `/quote/${quote.id}`);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeVisible();
  }
  const page = await open(guest, '/favourites');
  await heading(page, 'Saved quotes');
  await expect(page.locator('.quote-text')).toHaveCount(2);
  await shoot(page, 'public-favourites', { clipAbove: FOOTER });
});

test('credits', async () => {
  const page = await open(guest, '/credits');
  await heading(page, 'Credits & License Information');
  await shoot(page, 'public-credits', { fullPage: true });
});

test('page not found', async () => {
  const page = await open(guest, '/no-such-page');
  await heading(page, '404');
  await shoot(page, 'error-404', { clipAbove: FOOTER });
});

test('login', async () => {
  const page = await open(guest, '/login');
  await expect(page.getByLabel('Username')).toBeVisible();
  await shoot(page, 'auth-login', { clipAbove: FOOTER });
});

/* --- admin -------------------------------------------------------------- */

test('admin dashboard', async () => {
  const page = await open(admin, '/admin');
  await heading(page, 'Admin Dashboard');
  await shoot(page, 'admin-dashboard', { fullPage: true });
});

test('admin quotes', async () => {
  const page = await open(admin, '/admin/quotes');
  await heading(page, 'Manage Quotes');
  await expect(page.locator('table tbody tr').first()).toBeVisible();
  await shoot(page, 'admin-quotes', { fit: 'tbody tr' });
});

test('admin edit quote', async () => {
  const page = await open(admin, `/admin/quotes/${twain.id}/edit`);
  await heading(page, `Edit Quote #${twain.id}`);
  await expect(page.getByLabel('Quote Text')).toHaveValue(/Good friends, good books/);
  await shoot(page, 'admin-quote-edit', { clipAbove: FOOTER });
});

test('admin tags', async () => {
  const page = await open(admin, '/admin/tags');
  await heading(page, 'Manage Tags');
  await shoot(page, 'admin-tags', { fit: 'tbody tr' });
});

test('admin edit tag', async () => {
  const page = await open(admin, `/admin/tags/${humor.id}`);
  await heading(page, 'Edit tag: humor');
  await shoot(page, 'admin-tag-edit', { clipAbove: FOOTER });
});

test('admin settings', async () => {
  const page = await open(admin, '/admin/settings');
  await heading(page, 'Settings');
  await expect(page.getByLabel('Site Name')).toHaveValue('Zitatdatenbank');
  await shoot(page, 'admin-settings', { clipAbove: FOOTER });
});

test('admin settings: themes', async () => {
  const page = await open(admin, '/admin/settings');
  await page.getByRole('link', { name: 'Themes', exact: true }).click();
  await heading(page, 'Select Theme');
  await expect(page.locator('#theme_klassisch')).toBeChecked();
  await expect(page.locator('#color_navbar')).toHaveValue('#6b4c3b');
  await shoot(page, 'admin-settings-themes', { fullPage: true });
});

test('admin import and export', async () => {
  const page = await open(admin, '/admin/import');
  await heading(page, 'Import & Export');
  await shoot(page, 'admin-import', { clipAbove: FOOTER });
});

/* The CSP allows no inline handlers and no style attributes: these controls work through the page's scripts. */
test('browse: the sort menu applies', async () => {
  const page = await open(guest, '/browse');
  await page.getByRole('combobox', { name: 'Sort by' }).selectOption('oldest');
  await expect(page).toHaveURL(/[?&]sort=oldest/);
});

test('admin settings: theme cards, hex fields and reset work', async () => {
  const page = await open(admin, '/admin/settings/themes');
  await page.locator('.theme-card[data-theme=dunkel] > div').first().click(); // the preview, not the radio
  await expect(page.locator('#theme_dunkel')).toBeChecked();
  await expect(page.locator('#color_navbar')).toHaveValue('#1e1e2e');
  await page.locator('.color-hex[data-for=color_navbar]').fill('#123456');
  await expect(page.locator('#color_navbar')).toHaveValue('#123456');
  await page.locator('.theme-card[data-theme=klassisch] > div').first().click();
  await page.getByRole('button', { name: 'Reset to Defaults' }).click();
  await expect(page.locator('#toastContainer')).toContainText('Settings saved.');
});

test('admin backup', async () => {
  const page = await open(admin, '/admin/backup');
  await heading(page, 'Backup');
  if (await page.getByText('No backups available.').isVisible()) {
    await page.getByRole('button', { name: 'Create Backup' }).click();
    await expect(page.locator('table code').first()).toBeVisible();
  }
  backdateBackups();
  await page.goto('/admin/backup');
  await expect(page.getByText(BACKUP_NAME).first()).toBeVisible();
  await shoot(page, 'admin-backup', { clipAbove: FOOTER });
});

/* --- theme gallery (last: it switches the site's theme) ------------------ */

async function setTheme(key: string): Promise<void> {
  const page = await open(admin, '/admin/settings/themes');
  await page.locator(`#theme_${key}`).check();
  await page.locator('#themeForm').getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('#toastContainer')).toContainText('Settings saved.');
}

for (const key of THEMES) {
  test(`theme: ${key}`, async () => {
    await setTheme(key);
    const page = await open(guest, `/quote/${wilde.id}`);
    await heading(page, 'More quotes by Oscar Wilde');
    if (THEMES.indexOf(key) >= 5) await expect(page.locator('body')).toHaveClass(`theme-${key}`);
    // Navbar and the quote: enough to show the theme, small enough for 14 PNGs.
    await shoot(page, `theme-${key}`, { clipAbove: '#more', clipX: '.main-content' });
  });
}
