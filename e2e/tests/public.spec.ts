import {
  addQuotes,
  badges,
  cards,
  expect,
  heading,
  pageNav,
  quoteIds,
  randomQuote,
  searchAnswered,
  searchSite,
  test,
  total,
  uid,
} from './support';
import type { Page } from '@playwright/test';

/* Journeys through the public pages, as a guest in the default German UI
 * (the language switch has its own test). Quotes a test needs are added next
 * to it and carry a uid() word. */

const authorsOnPage = async (page: Page) =>
  (await cards(page).locator('.quote-author').allInnerTexts()).map((a) => a.trim());

async function search(page: Page, q: string): Promise<void> {
  await page.goto('/');
  await searchSite(page, q);
}

test.describe('home', () => {
  test('the random quote card links to its detail page, author and tags', async ({ page }) => {
    const random = randomQuote(page);
    // Quotes added by other tests may lack an author or tags: draw until one has both.
    await expect(async () => {
      await page.goto('/');
      await expect(random.locator('a.quote-author')).toBeVisible({ timeout: 100 });
      await expect(random.locator('a.tag').first()).toBeVisible({ timeout: 100 });
    }).toPass();
    const text = await random.locator('.quote-text').innerText();
    const author = (await random.locator('.quote-author').innerText()).trim();
    const tag = (await random.locator('a.tag').first().innerText()).trim();
    // The page draws a new quote on every load: follow its links by their targets.
    const authorUrl = await random.locator('.quote-author').getAttribute('href');
    const tagUrl = await random.locator('a.tag').first().getAttribute('href');

    await random.getByRole('link', { name: 'Zitatdetails' }).click();
    await expect(page).toHaveURL(/\/quote\/\d+$/);
    await expect(page.locator('.quote-text')).toHaveText(text, { useInnerText: true });
    await page.goto(authorUrl!);
    await heading(page, `Autor: ${author}`);
    await page.goto(tagUrl!);
    await heading(page, `Tag: ${tag}`);
  });

  test('"Neues Zitat" loads the page again, never from the cache', async ({ page }) => {
    const res = await page.goto('/');
    expect(res!.headers()['cache-control']).toBe('no-store');
    const texts = new Set<string>();
    for (let i = 0; i < 6; i++) {
      // Each click asks the server again for this page's data; the answer names a quote.
      const fresh = page.waitForResponse(
        (r) => new URL(r.url()).pathname.endsWith('__data.json') && r.status() === 200,
      );
      await page.getByRole('link', { name: 'Neues Zitat' }).click();
      expect((await fresh).headers()['cache-control']).toBe('no-store');
      await expect(randomQuote(page).locator('.quote-text')).not.toBeEmpty();
      texts.add(await randomQuote(page).locator('.quote-text').innerText());
    }
    expect(texts.size).toBeGreaterThan(1); // not the same quote six times over
  });

  test('the quote of the day stays while the random quote changes', async ({ page }) => {
    await page.goto('/');
    const today = page.getByRole('region', { name: 'Zitat des Tages' });
    const text = await today.locator('.quote-text').innerText();
    expect(text).not.toBe('');
    for (let i = 0; i < 3; i++) {
      await page.goto('/');
      await expect(today.locator('.quote-text')).toHaveText(text, { useInnerText: true });
    }
    await expect(today.locator('.quote-text')).toHaveAttribute('lang', 'de'); // German page, German quote
  });

  test('the totals count a new quote, author and tag at once', async ({ page }) => {
    await page.goto('/');
    const before = [
      await total(page, 'Zitate gesamt'),
      await total(page, 'Autoren'),
      await total(page, 'Tags'),
    ] as const;
    const w = uid();
    await addQuotes([{ text: `Totals ${w}`, author: `Author ${w}`, tags: `tag-${w}` }]);
    await page.goto('/');
    expect(await total(page, 'Zitate gesamt')).toBeGreaterThan(before[0]);
    expect(await total(page, 'Autoren')).toBeGreaterThan(before[1]);
    expect(await total(page, 'Tags')).toBeGreaterThan(before[2]);
  });

  test('the navigation, the quick links and the footer reach every section', async ({ page }) => {
    await page.goto('/credits');
    const nav = page.getByRole('navigation', { name: 'Hauptnavigation' });
    for (const [link, check] of [
      ['Durchsuchen', () => heading(page, 'Zitate durchsuchen')],
      ['Autoren', () => heading(page, /^Alle Autoren/)],
      ['Tags', () => heading(page, /^Alle Tags/)],
      ['Favoriten', () => heading(page, 'Gemerkte Zitate')],
      ['Startseite', () => expect(page.getByText('Zufallszitat')).toBeVisible()],
    ] as const) {
      await nav.getByRole('link', { name: link, exact: true }).click();
      await check();
      await expect(nav.getByRole('link', { name: link, exact: true })).toHaveAttribute('aria-current', 'page');
    }
    await page.getByRole('link', { name: 'Zitate durchsuchen' }).click();
    await heading(page, 'Zitate durchsuchen');
    await page.goto('/');
    await page.getByRole('link', { name: 'Alle Autoren' }).click();
    await heading(page, /^Alle Autoren/);
    await page.goto('/');
    await page.getByRole('link', { name: 'Alle Tags' }).click();
    await heading(page, /^Alle Tags/);
    await page.getByRole('link', { name: 'Credits & Lizenz' }).click();
    await heading(page, 'Credits & Lizenzinformationen');
    await page
      .getByRole('link', { name: /Zitatdatenbank/ })
      .first()
      .click(); // the brand
    await expect(page.getByText('Zufallszitat')).toBeVisible();
  });

  test('on a phone every section and the search stay in reach', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390); // nothing sticks out
    await page.getByRole('link', { name: 'Durchsuchen', exact: true }).click();
    await heading(page, 'Zitate durchsuchen');
    await page.getByRole('link', { name: 'Favoriten', exact: true }).click(); // the last one: the row scrolls to it
    await heading(page, 'Gemerkte Zitate');
    await searchSite(page, 'leben');
    await heading(page, 'Suchergebnisse für "leben"');
  });

  test('the first tab stop skips to the content', async ({ page }) => {
    await page.goto('/browse');
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Zum Inhalt springen' });
    await expect(skip).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#main$/);
  });
});

test.describe('browse', () => {
  test('the sort menu orders newest and oldest first; the language menu narrows; both keep each other', async ({
    page,
  }) => {
    const w = uid();
    await addQuotes([
      { text: `Sort one ${w}`, author: `Mmm ${w}`, tags: w },
      { text: `Sort two ${w}`, author: `Aaa ${w}`, tags: w, language: 'en' },
      { text: `Sort three ${w}`, author: `Zzz ${w}`, tags: w },
    ]);
    await search(page, w);
    await page
      .getByRole('region', { name: 'Passende Tags' })
      .getByRole('link', { name: new RegExp(`^${w}`) })
      .click();
    await heading(page, `Tag: ${w}`);
    const sort = page.getByRole('combobox', { name: 'Sortieren nach' });
    const language = page.getByRole('combobox', { name: 'Sprache' });
    await expect(sort).toHaveValue('newest');
    await expect(page.getByText(/^3 Zitate$/)).toBeVisible();
    expect(await authorsOnPage(page)).toEqual([`Zzz ${w}`, `Aaa ${w}`, `Mmm ${w}`]);

    await sort.selectOption('oldest');
    await expect(page).toHaveURL(/sort=oldest/);
    await expect.poll(() => authorsOnPage(page)).toEqual([`Mmm ${w}`, `Aaa ${w}`, `Zzz ${w}`]);
    await language.selectOption('de');
    await expect(page).toHaveURL(/language=de/);
    await expect(page).toHaveURL(/sort=oldest/); // the order stays
    await expect.poll(() => authorsOnPage(page)).toEqual([`Mmm ${w}`, `Zzz ${w}`]);
    await expect(sort).toHaveValue('oldest');
    await language.selectOption('en');
    await expect.poll(() => authorsOnPage(page)).toEqual([`Aaa ${w}`]);
    await expect(cards(page).locator('.quote-text')).toHaveAttribute('lang', 'en');
    await language.selectOption('');
    await expect.poll(() => authorsOnPage(page)).toEqual([`Mmm ${w}`, `Aaa ${w}`, `Zzz ${w}`]);
  });

  test('an author page and a tag page narrow the list to theirs', async ({ page }) => {
    const w = uid();
    await addQuotes([
      { text: `Filter one ${w}`, author: `Filtered ${w}`, tags: `ft-${w}, other-${w}` },
      { text: `Filter two ${w}`, author: `Filtered ${w}` },
      { text: `Filter three ${w}`, author: `Someone ${w}`, tags: `ft-${w}` },
    ]);
    await search(page, w);
    await cards(page)
      .getByRole('link', { name: `Filtered ${w}` })
      .first()
      .click();
    await heading(page, `Autor: Filtered ${w}`);
    await expect(page).toHaveURL(new RegExp(`/authors/\\d+-filtered-${w}$`));
    await expect(cards(page)).toHaveCount(2);
    await expect(page.getByText(/^2 Zitate$/)).toBeVisible();
    await badges(page)
      .filter({ hasText: `ft-${w}` })
      .click();
    await heading(page, `Tag: ft-${w}`);
    await expect(page).toHaveURL(new RegExp(`/tags/\\d+-ft-${w}$`));
    await expect(cards(page)).toHaveCount(2);
    expect(await authorsOnPage(page)).toEqual([`Someone ${w}`, `Filtered ${w}`]);
  });

  test('an address with the wrong name behind the number moves to the right one; without a number it is a 404', async ({
    page,
  }) => {
    const w = uid();
    await addQuotes([{ text: `Slug ${w}`, author: `Renamed ${w}`, tags: `slug-${w}` }]);
    await search(page, w);
    await cards(page)
      .getByRole('link', { name: `Renamed ${w}` })
      .click();
    await heading(page, `Autor: Renamed ${w}`);
    const right = new URL(page.url()).pathname;
    const id = right.match(/\/authors\/(\d+)-/)![1];
    for (const wrong of [`/authors/${id}`, `/authors/${id}-someone-else`, `/authors/${id}-`]) {
      const res = await page.goto(wrong);
      expect(res!.request().redirectedFrom()?.url(), wrong).toContain(wrong);
      expect(new URL(page.url()).pathname).toBe(right);
      await heading(page, `Autor: Renamed ${w}`);
    }
    for (const missing of ['/authors/someone', '/authors/999999999-nobody', '/tags/999999999', '/tags/x']) {
      expect((await page.goto(missing))!.status(), missing).toBe(404);
      await expect(page.getByText('Seite nicht gefunden.')).toBeVisible();
    }
  });

  test('a list without quotes says so', async ({ page }) => {
    const w = uid();
    await addQuotes([{ text: `Only German ${w}`, tags: `empty-${w}` }]);
    await search(page, w);
    await page
      .getByRole('region', { name: 'Passende Tags' })
      .getByRole('link', { name: new RegExp(`^empty-${w}`) })
      .click();
    await heading(page, `Tag: empty-${w}`); // the tag's page (the search page has a language menu too)
    await page.getByRole('combobox', { name: 'Sprache' }).selectOption('en');
    await expect(page.getByText('Keine Zitate gefunden.')).toBeVisible();
    await expect(cards(page)).toHaveCount(0);
  });

  test('all quotes page with Weiter and Zurück, newest first', async ({ page }) => {
    await page.goto('/browse');
    await expect(page.getByText(/^\d+ Zitate$/)).toBeVisible();
    const firstIds = await quoteIds(page);
    expect(firstIds).toHaveLength(20);
    expect(firstIds).toEqual([...firstIds].sort((a, b) => b - a));
    await expect(pageNav(page).getByRole('link', { name: /Zurück/ })).toHaveCount(0); // nothing before the first page
    await pageNav(page)
      .getByRole('link', { name: /Weiter/ })
      .click();
    await expect(page).toHaveURL(/after=\d+/);
    const secondIds = await quoteIds(page);
    expect(secondIds).toHaveLength(20);
    expect(Math.max(...secondIds)).toBeLessThan(Math.min(...firstIds));
    await pageNav(page)
      .getByRole('link', { name: /Weiter/ })
      .click();
    await expect.poll(async () => Math.max(...(await quoteIds(page)))).toBeLessThan(Math.min(...secondIds));
    await pageNav(page)
      .getByRole('link', { name: /Zurück/ })
      .click();
    await expect(page).toHaveURL(/before=\d+/);
    await expect.poll(() => quoteIds(page)).toEqual(secondIds); // the very page that was left
  });

  test('"Älteste zuerst" pages forward from the oldest quote', async ({ page }) => {
    await page.goto('/browse?sort=oldest');
    const firstIds = await quoteIds(page);
    expect(firstIds).toEqual([...firstIds].sort((a, b) => a - b));
    await pageNav(page)
      .getByRole('link', { name: /Weiter/ })
      .click();
    await expect(page).toHaveURL(/sort=oldest/);
    await expect.poll(async () => Math.min(...(await quoteIds(page)))).toBeGreaterThan(Math.max(...firstIds));
  });

  test('a narrowed list pages too, and keeps what it is narrowed to', async ({ page }) => {
    await page.goto('/browse?language=en');
    await expect(page.getByRole('combobox', { name: 'Sprache' })).toHaveValue('en');
    const firstIds = await quoteIds(page);
    await pageNav(page)
      .getByRole('link', { name: /Weiter/ })
      .click();
    await expect(page).toHaveURL(/language=en/);
    await expect(page).toHaveURL(/after=\d+/);
    await expect.poll(async () => Math.max(...(await quoteIds(page)))).toBeLessThan(Math.min(...firstIds));
    await expect(cards(page).locator('.quote-text').first()).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('combobox', { name: 'Sprache' })).toHaveValue('en');
  });
});

test.describe('authors and tags', () => {
  const names = (page: Page) => page.locator('.name-grid a');
  const count = async (page: Page, name: RegExp) =>
    Number((await page.getByRole('heading', { name }).innerText()).match(/\(([\d.]+)\)/)![1]!.replace(/\D/g, ''));

  test('the letter bar filters the authors; "Alle" shows them all; an author opens their quotes', async ({ page }) => {
    await page.goto('/authors');
    const all = await count(page, /^Alle Autoren/);
    await page.getByRole('link', { name: 'G', exact: true }).click();
    await expect(page).toHaveURL(/letter=G/);
    await expect(page.getByRole('link', { name: 'G', exact: true })).toHaveAttribute('aria-current', 'true');
    const listed = await names(page).allInnerTexts();
    expect(listed.length).toBeGreaterThan(0);
    for (const name of listed) expect(name.trim()).toMatch(/^G/i);
    expect(await count(page, /^Alle Autoren/)).toBeLessThan(all);
    await page.getByRole('link', { name: 'Alle', exact: true }).click();
    await expect(page).not.toHaveURL(/letter=/);
    // other tests add authors meanwhile: at least the ones counted before
    expect(await count(page, /^Alle Autoren/)).toBeGreaterThanOrEqual(all);
    await page.getByRole('link', { name: 'J', exact: true }).click();
    await page.getByRole('link', { name: /Johann Wolfgang von Goethe/ }).click();
    await heading(page, 'Autor: Johann Wolfgang von Goethe');
    await expect(page).toHaveURL(/\/authors\/\d+-johann-wolfgang-von-goethe$/);
  });

  test('more than 50 authors under one letter page with numbered links', async ({ page }) => {
    const w = uid();
    await addQuotes(
      Array.from({ length: 51 }, (_, i) => ({ text: `Pager ${i}`, author: `Q${w} ${String(i).padStart(2, '0')}` })),
    );
    await page.goto('/authors?letter=Q');
    const nav = pageNav(page);
    await expect(names(page)).toHaveCount(50);
    await expect(nav.getByRole('link', { name: '1', exact: true })).toHaveAttribute('aria-current', 'page');
    await nav.getByRole('link', { name: /Weiter/ }).click();
    await expect(page).toHaveURL(/letter=Q/);
    await expect(page).toHaveURL(/page=2/);
    await expect(nav.getByRole('link', { name: '2', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(names(page).first()).toBeVisible();
    await nav.getByRole('link', { name: /Zurück/ }).click();
    await expect(page).toHaveURL(/page=1/);
    await expect(names(page)).toHaveCount(50);
    await nav.getByRole('link', { name: '2', exact: true }).click();
    await expect(page).toHaveURL(/letter=Q.*page=2/);
  });

  test('the tag index counts quotes per tag, pages, and opens a tag', async ({ page }) => {
    await page.goto('/tags');
    const nav = pageNav(page);
    const counts = (await names(page).locator('.count').allInnerTexts()).map(Number);
    expect(counts).toEqual([...counts].sort((a, b) => b - a)); // most-used first
    await nav.getByRole('link', { name: /Weiter/ }).click();
    await expect(page).toHaveURL(/page=2/);
    await nav.getByRole('link', { name: '1', exact: true }).click();
    await expect(page).toHaveURL(/page=1/);
    const humor = names(page).filter({ hasText: /^\s*humor\s*\d+\s*$/ });
    const n = Number(await humor.locator('.count').innerText());
    await humor.click();
    await heading(page, 'Tag: humor');
    await expect(cards(page)).toHaveCount(Math.min(n, 20));
  });
});

test.describe('search', () => {
  test('the navbar search finds a quote by the words of its text, and offers the authors and tags of that name', async ({
    page,
  }) => {
    const w = uid();
    const a = uid();
    const t = uid();
    await addQuotes([
      { text: `Searchable text ${w}`, author: `Writer ${a}` },
      { text: `Tagged one ${uid()}`, tags: t },
    ]);
    await search(page, w);
    await heading(page, `Suchergebnisse für "${w}"`);
    await expect(page.getByRole('searchbox')).toHaveValue(w); // the navbar keeps the query
    await expect(page.locator('.quote-text')).toHaveText(`Searchable text ${w}`);
    await expect(page.locator('.quote-text mark')).toHaveText(w); // the hit is marked
    await expect(page.getByText(/^1 Treffer$/)).toBeVisible();

    await search(page, a); // no text has the author's name: the author is offered
    await expect(page.getByText('Keine Ergebnisse gefunden.')).toBeVisible();
    await page
      .getByRole('region', { name: 'Passende Autoren' })
      .getByRole('link', { name: new RegExp(`^Writer ${a}`) })
      .click();
    await heading(page, `Autor: Writer ${a}`);
    await expect(page.locator('.quote-text')).toHaveText(`Searchable text ${w}`);

    await search(page, t);
    await page
      .getByRole('region', { name: 'Passende Tags' })
      .getByRole('link', { name: new RegExp(`^${t}`) })
      .click();
    await heading(page, `Tag: ${t}`);
    await expect(page.locator('.quote-text')).toContainText('Tagged one');
  });

  test('typing in the search offers matching authors and tags as links', async ({ page }) => {
    const w = uid();
    await addQuotes([{ text: `Suggested ${uid()}`, author: `Poet ${w}`, tags: `mood-${w}` }]);
    await page.goto('/');
    const offered = page.getByRole('group', { name: 'Vorschläge' });
    await page.getByRole('searchbox').pressSequentially(`poet ${w.slice(0, 7)}`);
    await expect(offered.getByRole('link', { name: new RegExp(`^Poet ${w}`) })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(offered).toBeHidden();
    await page.getByRole('searchbox').fill(`mood ${w}`);
    await offered.getByRole('link', { name: new RegExp(`^mood-${w}`) }).click();
    await heading(page, `Tag: mood-${w}`);
    await expect(offered).toBeHidden(); // and the offer is gone on the page it led to
  });

  test('searching within an author or a tag narrows the hits, and the narrowing can be lifted', async ({ page }) => {
    const w = uid();
    await addQuotes([
      { text: `Narrow ${w} first`, author: `Scoped ${w}`, tags: `scope-${w}` },
      { text: `Narrow ${w} second`, author: `Other ${w}` },
    ]);
    await search(page, w);
    await expect(cards(page)).toHaveCount(2);
    await cards(page)
      .getByRole('link', { name: `Scoped ${w}` })
      .click();
    await page.getByLabel('In diesen Zitaten suchen').fill(`narrow ${w}`);
    await page.getByLabel('In diesen Zitaten suchen').press('Enter');
    await expect(page).toHaveURL(/author=\d+/);
    await expect(cards(page)).toHaveCount(1);
    await expect(page.locator('.quote-text')).toHaveText(`Narrow ${w} first`);
    await page.getByRole('link', { name: new RegExp(`^Autor: Scoped ${w}`) }).click(); // the chip lifts it
    await expect(page).not.toHaveURL(/author=/);
    await expect(cards(page)).toHaveCount(2);
    await page.getByRole('combobox', { name: 'Sprache' }).selectOption('en');
    await expect(page.getByText('Keine Ergebnisse gefunden.')).toBeVisible();
  });

  test('no hits and an empty query say so', async ({ page }) => {
    await page.goto('/search');
    await heading(page, 'Suche');
    await expect(cards(page)).toHaveCount(0);
    await expect(page.getByText('Keine Ergebnisse gefunden.')).toBeHidden();
    await page.getByRole('searchbox').fill(uid());
    await page.getByRole('button', { name: 'Suchen' }).click();
    await expect(page).toHaveURL(/\?q=zq/);
    await searchAnswered(page);
    await expect(page.getByText('Keine Ergebnisse gefunden.')).toBeVisible();
  });

  test('more than 20 hits page with numbered links, and only to pages that exist', async ({ page }) => {
    const w = uid();
    const ids = await addQuotes(Array.from({ length: 21 }, (_, i) => ({ text: `Many hits ${i} ${w}` })));
    await search(page, w);
    await expect(cards(page)).toHaveCount(20);
    await expect(page.getByText(/^21 Treffer$/)).toBeVisible();
    const nav = pageNav(page);
    await expect(nav.getByRole('link')).toHaveText(['1', '2', /Weiter/]);
    const first = await quoteIds(page);
    await nav.getByRole('link', { name: '2', exact: true }).click();
    await expect(cards(page)).toHaveCount(1);
    await expect(nav.getByRole('link')).toHaveText([/Zurück/, '1', '2']);
    expect([...first, ...(await quoteIds(page))].sort((a, b) => a - b)).toEqual(ids); // each hit once
  });

  test('FULLTEXT operators and markup in a query are plain text', async ({ page }) => {
    const w = uid();
    await addQuotes([{ text: `Operators ${w}` }]);
    await search(page, `+${w}* -"(nothing)" ~@<>`);
    await expect(page.getByText('Keine Ergebnisse gefunden.')).toBeVisible(); // "nothing" is a word like any other: required
    await search(page, `+${w}* ~@<>()"`);
    await expect(page.locator('.quote-text')).toHaveText(`Operators ${w}`);
    await search(page, '<img src=x onerror=alert(1)>');
    await heading(page, 'Suchergebnisse für "<img src=x onerror=alert(1)>"');
    await search(page, '%_');
    await expect(page.getByText('Keine Ergebnisse gefunden.')).toBeVisible(); // no word in it: nothing can match
    await expect(cards(page)).toHaveCount(0);
  });
});

test.describe('quote detail', () => {
  test('shows text, author, tags, number, more quotes by the author, and a way back', async ({ page }) => {
    const w = uid();
    const [first, second] = await addQuotes([
      { text: `First line ${w} // second line`, author: `Detail ${w}`, tags: `dt-${w}` },
      { text: `Another one ${uid()}`, author: `Detail ${w}` },
    ]);
    await page.goto(`/quote/${first}`);
    await expect(page.locator('.quote-text')).toHaveText(`First line ${w}\nsecond line`, { useInnerText: true });
    await expect(page.locator('.quote-text br')).toHaveCount(1); // ` // ` is a line break
    await expect(page.getByText(`Nr. ${first}`)).toBeVisible();
    await expect(page).toHaveTitle(new RegExp(`^First line ${w} second line — Detail ${w} - `));
    await heading(page, `Weitere Zitate von Detail ${w}`);
    await page.getByRole('link', { name: /^Another one/ }).click();
    await expect(page).toHaveURL(new RegExp(`/quote/${second}$`));
    await page.getByRole('link', { name: `Detail ${w}`, exact: true }).click();
    await heading(page, `Autor: Detail ${w}`);
    await page.goto(`/quote/${first}`);
    await page.getByRole('link', { name: `dt-${w}` }).click();
    await heading(page, `Tag: dt-${w}`);
    await page.goto(`/quote/${first}`);
    await page.getByRole('link', { name: 'Zurück zur Übersicht' }).click();
    await heading(page, 'Zitate durchsuchen');
  });

  test('a quote without author says "Unbekannt"; markup in a quote stays text', async ({ page }) => {
    const w = uid();
    const [id] = await addQuotes([{ text: `<b>bold</b> <script>alert(1)</script> ${w}` }]);
    await page.goto(`/quote/${id}`);
    await expect(page.locator('.quote-author')).toHaveText('Unbekannt');
    await expect(page.locator('.quote-text')).toHaveText(`<b>bold</b> <script>alert(1)</script> ${w}`);
    await expect(page.locator('.quote-text b')).toHaveCount(0);
  });

  test('a link to a quote shows it in a preview: title, description and what it is', async ({ page }) => {
    const w = uid();
    const [id] = await addQuotes([{ text: `Shared wisdom ${w}`, author: `Sharer ${w}`, language: 'en' }]);
    await page.goto(`/quote/${id}`);
    const meta = (name: string) => page.locator(`meta[property="${name}"], meta[name="${name}"]`);
    await expect(meta('og:title')).toHaveAttribute('content', new RegExp(`^Shared wisdom ${w} — Sharer ${w} - `));
    await expect(meta('og:description')).toHaveAttribute('content', `Shared wisdom ${w} — Sharer ${w}`);
    await expect(meta('description')).toHaveAttribute('content', `Shared wisdom ${w} — Sharer ${w}`);
    await expect(meta('og:type')).toHaveAttribute('content', 'article');
    await expect(meta('og:url')).toHaveAttribute('content', new RegExp(`/quote/${id}$`));
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', new RegExp(`/quote/${id}$`));
    const data = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
    expect(data).toMatchObject({
      '@type': 'Quotation',
      text: `Shared wisdom ${w}`,
      inLanguage: 'en',
      creator: { '@type': 'Person', name: `Sharer ${w}` },
    });
    await expect(page.locator('.quote-text')).toHaveAttribute('lang', 'en'); // an English quote on a German page
  });

  test('an unknown quote number is a 404 with a message', async ({ page }) => {
    for (const path of ['/quote/999999999', '/quote/abc', '/quote/1e3']) {
      const res = await page.goto(path);
      expect(res!.status(), path).toBe(404);
      await expect(page.getByText('Zitat nicht gefunden.')).toBeVisible();
    }
  });
});

test('credits name both sources and licences, links open in a new tab', async ({ page }) => {
  await page.goto('/credits');
  await heading(page, 'Credits & Lizenzinformationen');
  await expect(page.getByText('Zitate in englischer Sprache, Quelle „Kaggle“')).toBeVisible();
  for (const name of [/datenbörse\.net/, /kaggle\.com/, /Creative Commons BY-SA 3\.0/, /CC0 1\.0 Universal/]) {
    const link = page.getByRole('link', { name });
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  }
});

test('an unknown page is a 404 with a way home', async ({ page }) => {
  const res = await page.goto('/no-such-page');
  expect(res!.status()).toBe(404);
  await expect(page.getByText('Seite nicht gefunden.')).toBeVisible();
  await page.getByRole('link', { name: 'Startseite' }).last().click();
  await expect(page.getByText('Zufallszitat')).toBeVisible();
});

test('the language switch keeps the page and lasts', async ({ page }) => {
  await page.goto('/authors');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await page.getByRole('link', { name: 'EN', exact: true }).click();
  await heading(page, /^All Authors/);
  await expect(page).toHaveURL(/\/authors$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.getByRole('link', { name: 'Browse', exact: true }).click();
  await heading(page, 'Browse Quotes');
  await expect(page.getByText(/^[\d,]+ quotes$/)).toBeVisible();
  await page.goto('/credits');
  await expect(page.getByText('Quotes in English, source "Kaggle"')).toBeVisible();
  await page.getByRole('link', { name: 'DE', exact: true }).click();
  await heading(page, 'Credits & Lizenzinformationen');
  await page.goto('/set-lang/fr'); // no such language: nothing changes
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page.getByText('Zufallszitat')).toBeVisible();
});

test('the site, the robots file and the sitemap name the same pages', async ({ page, request }) => {
  const w = uid();
  const [id] = await addQuotes([{ text: `Mapped ${w}`, author: `Mapped ${w}`, tags: `map-${w}` }]);
  const robots = await (await request.get('/robots.txt')).text();
  expect(robots).toContain('Disallow: /admin');
  const sitemap = robots.match(/^Sitemap: (.+)$/m)![1]!;
  expect(new URL(sitemap).pathname).toBe('/sitemap.xml');

  const index = await (await request.get('/sitemap.xml')).text();
  const files = [...index.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]!).pathname);
  expect(files[0]).toBe('/sitemaps/pages.xml');
  const all = (await Promise.all(files.map(async (file) => (await request.get(file)).text()))).join('');
  const paths = [...all.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]!).pathname);
  for (const expected of ['/', '/browse', '/authors', '/tags', '/credits', `/quote/${id}`])
    expect(paths).toContain(expected);
  const author = paths.find((path) => path.endsWith(`-mapped-${w}`) && path.startsWith('/authors/'));
  const tag = paths.find((path) => path.endsWith(`-map-${w}`) && path.startsWith('/tags/'));
  await page.goto(author!);
  await heading(page, `Autor: Mapped ${w}`);
  await page.goto(tag!);
  await heading(page, `Tag: map-${w}`);
  expect((await request.get('/sitemaps/other.xml')).status()).toBe(404);
});
