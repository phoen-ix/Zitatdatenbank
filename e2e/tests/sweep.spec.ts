import { apiQuotes } from '../docs/seed';
import { addQuotes, expect, heading, login, newAdmin, searchAnswered, test, uid } from './support';
import type { Page } from '@playwright/test';

/* Breadth: every page of the site (the JSON API is api.spec.ts; tests/test_hand_lists.py checks the
 * lists against web/src/routes) as guest and as admin, in German and English. Each page must show
 * its own heading or landmark; the fixture fails on page errors, console errors (CSP) and 5xx.
 * That a guest is refused everywhere under /admin is walked in guests.global.spec.ts, and on every API
 * route in backend/tests/test_routes_refuse_guests.py. */

/** The sweep's own tag: the shared "humor" one would change the counts public.spec.ts reads while it runs. */
const TAG = `sweep-${uid()}`;

const L = {
  de: {
    random: 'Zufallszitat',
    browse: 'Zitate durchsuchen',
    authors: /^Alle Autoren/,
    tags: /^Alle Tags/,
    search: 'Suche',
    results: /^Suchergebnisse für/,
    missing: 'Zitat nicht gefunden.',
    more: /^Weitere Zitate von/,
    credits: 'Credits & Lizenzinformationen',
    user: 'Benutzername',
    dashboard: 'Admin-Dashboard',
    author: 'Autor',
    saved: 'Gemerkte Zitate',
    logout: 'Abmelden',
    login: 'Anmelden',
    quotes: 'Zitate verwalten',
    add: 'Zitat hinzufügen',
    edit: 'Zitat bearbeiten',
    manageTags: 'Tags verwalten',
    editTag: `Tag bearbeiten: ${TAG}`,
    settings: 'Einstellungen',
    siteName: 'Seitenname',
    themes: 'Thema auswählen',
    log: 'Protokoll',
    importing: 'Import & Export',
  },
  en: {
    random: 'Random Quote',
    browse: 'Browse Quotes',
    authors: /^All Authors/,
    tags: /^All Tags/,
    search: 'Search',
    results: /^Search results for/,
    missing: 'Quote not found.',
    more: /^More quotes by/,
    credits: 'Credits & License Information',
    user: 'Username',
    dashboard: 'Admin Dashboard',
    author: 'Author',
    saved: 'Saved quotes',
    logout: 'Logout',
    login: 'Login',
    quotes: 'Manage Quotes',
    add: 'Add Quote',
    edit: 'Edit Quote',
    manageTags: 'Manage Tags',
    editTag: `Edit tag: ${TAG}`,
    settings: 'Settings',
    siteName: 'Site Name',
    themes: 'Select Theme',
    log: 'Log',
    importing: 'Import & Export',
  },
};
type Labels = (typeof L)['de'];

const PUBLIC: [string, (p: Page, l: Labels) => Promise<void>][] = [
  ['/', (p, l) => expect(p.getByText(l.random)).toBeVisible()],
  ['/browse', (p, l) => heading(p, l.browse)],
  ['/browse?sort=oldest&language=en', (p, l) => heading(p, l.browse)],
  ['/authors', (p, l) => heading(p, l.authors)],
  ['/authors?letter=J', (p) => expect(p.getByRole('link', { name: /Johann Wolfgang von Goethe/ })).toBeVisible()],
  ['/authors/{author}', (p, l) => heading(p, `${l.author}: Oscar Wilde`)],
  ['/tags', (p, l) => heading(p, l.tags)],
  ['/tags?page=2', (p, l) => heading(p, l.tags)],
  ['/tags/{tag}', (p) => heading(p, `Tag: ${TAG}`)],
  ['/search', (p, l) => heading(p, l.search)],
  ['/search?q=life', (p, l) => searchAnswered(p).then(() => heading(p, l.results))],
  ['/quote/{id}', (p, l) => heading(p, l.more)],
  ['/quote/999999999', (p, l) => expect(p.getByText(l.missing)).toBeVisible()],
  ['/favourites', (p, l) => heading(p, l.saved)],
  ['/credits', (p, l) => heading(p, l.credits)],
  ['/no-such-page', (p) => heading(p, '404')],
];

const ADMIN: [string, (p: Page, l: Labels) => Promise<void>][] = [
  ['/login', (p, l) => heading(p, l.dashboard)], // signed in: straight on to the dashboard
  ['/admin', (p, l) => heading(p, l.dashboard)],
  ['/admin/quotes', (p, l) => heading(p, l.quotes)],
  ['/admin/quotes?q=life', (p, l) => heading(p, l.quotes)],
  ['/admin/quotes?tag={tagId}', (p, l) => heading(p, l.quotes)],
  ['/admin/quotes/add', (p, l) => heading(p, l.add)],
  ['/admin/quotes/{id}/edit', (p, l) => heading(p, new RegExp(`^${l.edit} #\\d+$`))],
  ['/admin/tags', (p, l) => heading(p, l.manageTags)],
  [`/admin/tags?q=${TAG}`, (p, l) => heading(p, l.manageTags)],
  ['/admin/tags/{tagId}', (p, l) => heading(p, l.editTag)],
  ['/admin/settings', (p, l) => expect(p.getByLabel(l.siteName)).toBeVisible()],
  ['/admin/settings/themes', (p, l) => heading(p, l.themes)],
  ['/admin/backup', (p, l) => heading(p, l.log)],
  ['/admin/import', (p, l) => heading(p, l.importing)],
];

async function visit(page: Page, path: string, check: () => Promise<void>): Promise<void> {
  const res = await page.goto(path);
  expect(res!.status(), path).toBeLessThan(500);
  await check();
}

/** A quote by Oscar Wilde tagged TAG, and the addresses of the three: `{id}`, `{author}`, `{tag}` (`{tagId}`: its number). */
async function places(): Promise<(path: string) => string> {
  const [id] = await addQuotes([{ text: `Sweep ${uid()}`, author: 'Oscar Wilde', tags: TAG, language: 'en' }]);
  const quote = (await apiQuotes({ ids: String(id) }))[0]!;
  const tagged = quote.tags[0]!;
  const author = `${quote.author!.id}-${quote.author!.slug}`;
  const tag = `${tagged.id}-${tagged.slug}`;
  return (path) =>
    path
      .replace('{id}', String(id))
      .replace('{author}', author)
      .replace('{tag}', tag)
      .replace('{tagId}', String(tagged.id));
}

for (const lang of ['de', 'en'] as const) {
  const l = L[lang];

  test(`guest (${lang}): every public page renders`, async ({ page }) => {
    const at = await places();
    if (lang === 'en') await page.goto('/set-lang/en');
    for (const [path, check] of PUBLIC) await visit(page, at(path), () => check(page, l));
    await visit(page, '/login', () => expect(page.getByLabel(l.user)).toBeVisible());
    expect((await page.request.get('/logout')).status(), 'GET /logout').toBe(405);
  });

  test(`admin (${lang}): every page renders, public ones too`, async ({ page }) => {
    await login(page, '/login', newAdmin()); // its own: the sign-out at the end ends every session of the admin
    await heading(page, L.de.dashboard);
    const at = await places();
    if (lang === 'en') await page.goto('/set-lang/en');
    for (const [path, check] of [...PUBLIC, ...ADMIN]) await visit(page, at(path), () => check(page, l));
    await page.getByRole('button', { name: l.logout }).click();
    await expect(page.getByRole('link', { name: l.login })).toBeVisible();
  });
}
