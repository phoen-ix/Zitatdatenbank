import { addQuotes, badges, cards, expect, heading, randomQuote, searchSite, test, uid } from './support';
import type { Page } from '@playwright/test';

/* What a visitor does with a quote: copy it, share it, save it for later. The saved quotes live in
 * the visitor's browser only; what the admin's edits do to them is a hand-over (usecases, U11). */

const card = (page: Page, text: string) => cards(page).filter({ hasText: text });
const texts = (page: Page) => page.locator('.main-content .quote-text');

/** The list of a tag, reached from one of its quotes. */
async function openTag(page: Page, quote: number, tag: string): Promise<void> {
  await page.goto(`/quote/${quote}`);
  await badges(page).filter({ hasText: tag }).click();
  await heading(page, `Tag: ${tag}`);
}

test.describe('copy and share', () => {
  test('"Kopieren" puts the quote and its author on the clipboard, and says so for a moment', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const w = uid();
    const [named, unnamed] = await addQuotes([
      { text: `Copy me ${w} // second line`, author: `Copier ${w}`, citation: 'Collected Copies, p. 3' },
      { text: `Nobody said ${w}` },
    ]);
    await page.clock.install();
    await page.goto(`/quote/${named}`);
    await page.getByRole('button', { name: 'Kopieren' }).click();
    await expect(page.getByRole('button', { name: 'Kopiert' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      `„Copy me ${w}\nsecond line“ — Copier ${w}, Collected Copies, p. 3`,
    );
    await page.clock.runFor(2_500);
    await expect(page.getByRole('button', { name: 'Kopieren' })).toBeVisible(); // ready for the next copy
    await expect(page.getByRole('button', { name: 'Teilen' })).toHaveCount(0); // this desktop has nothing to share with

    await page.goto(`/quote/${unnamed}`);
    await page.getByRole('button', { name: 'Kopieren' }).click();
    await expect(page.getByRole('button', { name: 'Kopiert' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`„Nobody said ${w}“ — Unbekannt`);
  });

  test('"Teilen" hands the quote, its author and its address to the device, where the device can share', async ({
    page,
    baseURL,
  }) => {
    // The share sheet is the device's (a phone has one, this desktop browser does not): the test stands
    // in for it and keeps what the site hands over.
    await page.addInitScript(() => {
      navigator.share = (data) => {
        (window as unknown as { shared: unknown }).shared = data;
        return Promise.resolve();
      };
    });
    const w = uid();
    const [id] = await addQuotes([{ text: `Share me ${w}`, author: `Sharer ${w}`, citation: 'Letters' }]);
    await page.goto(`/quote/${id}`);
    await page.getByRole('button', { name: 'Teilen' }).click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { shared: unknown }).shared))
      .toEqual({
        title: `Sharer ${w}`,
        text: `„Share me ${w}“ — Sharer ${w}, Letters`,
        url: `${new URL(baseURL!).origin}/quote/${id}`,
      });
  });
});

test.describe('saved quotes', () => {
  test('a quote saved on a list is on "Favoriten", the last saved first, also after a reload; un-saved there, it leaves at once', async ({
    page,
  }) => {
    const w = uid();
    const [one] = await addQuotes([
      { text: `Keep one ${w}`, tags: `saved-${w}` },
      { text: `Keep two ${w}`, tags: `saved-${w}` },
    ]);
    await openTag(page, one, `saved-${w}`);
    for (const name of ['one', 'two']) {
      await card(page, `Keep ${name} ${w}`).getByRole('button', { name: 'Merken' }).click();
      await expect(card(page, `Keep ${name} ${w}`).getByRole('button', { name: 'Gemerkt' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    }
    await page.getByRole('link', { name: 'Favoriten', exact: true }).click();
    await heading(page, 'Gemerkte Zitate');
    await expect(texts(page)).toHaveText([`Keep two ${w}`, `Keep one ${w}`]);
    await page.reload();
    await expect(texts(page)).toHaveText([`Keep two ${w}`, `Keep one ${w}`]);

    await card(page, `Keep two ${w}`).getByRole('button', { name: 'Gemerkt' }).click();
    await expect(texts(page)).toHaveText([`Keep one ${w}`]);
    await card(page, `Keep one ${w}`).getByRole('button', { name: 'Gemerkt' }).click();
    await expect(page.getByText('Noch nichts gemerkt.')).toBeVisible();
    await openTag(page, one, `saved-${w}`); // and the list they were saved on offers to save them again
    await expect(cards(page).getByRole('button', { name: 'Merken' })).toHaveCount(2);
  });

  test('the home page and the detail page save too', async ({ page }) => {
    await page.goto('/');
    const random = (await randomQuote(page).locator('.quote-text').innerText()).trim();
    await randomQuote(page).getByRole('button', { name: 'Merken' }).click();
    await expect(randomQuote(page).getByRole('button', { name: 'Gemerkt' })).toBeVisible();
    await randomQuote(page).getByRole('link', { name: 'Zitatdetails' }).click();
    await expect(page).toHaveURL(/\/quote\/\d+$/);
    await expect(page.getByRole('button', { name: 'Gemerkt' })).toHaveAttribute('aria-pressed', 'true'); // the same quote, saved
    await page.getByRole('button', { name: 'Gemerkt' }).click();
    await expect(page.getByRole('button', { name: 'Merken' })).toHaveAttribute('aria-pressed', 'false');
    await page.getByRole('button', { name: 'Merken' }).click();
    await page.getByRole('link', { name: 'Favoriten', exact: true }).click();
    await heading(page, 'Gemerkte Zitate');
    await expect(texts(page)).toHaveCount(1);
    expect((await texts(page).innerText()).trim()).toBe(random);
  });

  test('saving in one tab shows in the other at once; another visitor has none of it', async ({
    page,
    browser,
    baseURL,
  }) => {
    const w = uid();
    const [id] = await addQuotes([{ text: `Two tabs ${w}` }]);
    await page.goto(`/quote/${id}`);
    const tab = await page.context().newPage();
    await tab.goto(`/quote/${id}`);
    await page.getByRole('button', { name: 'Merken' }).click();
    await expect(tab.getByRole('button', { name: 'Gemerkt' })).toBeVisible(); // no reload

    await tab.goto('/favourites');
    await expect(texts(tab)).toHaveText([`Two tabs ${w}`]);
    const stranger = await (await browser.newContext({ baseURL })).newPage();
    await stranger.goto('/favourites');
    await expect(stranger.getByText('Noch nichts gemerkt.')).toBeVisible();
    await stranger.context().close();

    await page.getByRole('button', { name: 'Gemerkt' }).click();
    await expect(tab.getByText('Noch nichts gemerkt.')).toBeVisible(); // the list in the other tab follows
  });
});

test('without scripts a visitor still reads, searches and pages; what needs scripts is switched off, not dead', async ({
  browser,
  baseURL,
}) => {
  const w = uid();
  const [id] = await addQuotes([{ text: `Plain page ${w}`, author: `Plain ${w}`, tags: `plain-${w}` }]);
  const page = await (await browser.newContext({ baseURL, javaScriptEnabled: false })).newPage();
  await page.goto(`/quote/${id}`);
  await expect(page.locator('.quote-text')).toHaveText(`Plain page ${w}`);
  for (const name of ['Kopieren', 'Merken']) await expect(page.getByRole('button', { name })).toBeDisabled();
  await page.getByRole('link', { name: `Plain ${w}` }).click();
  await heading(page, `Autor: Plain ${w}`);
  await searchSite(page, w);
  await heading(page, `Suchergebnisse für "${w}"`);
  await expect(texts(page)).toHaveText([`Plain page ${w}`]);
  await page.getByRole('link', { name: 'Durchsuchen', exact: true }).click();
  await heading(page, 'Zitate durchsuchen');
  await page
    .getByRole('navigation', { name: 'Seitennavigation' })
    .getByRole('link', { name: /Weiter/ })
    .click();
  await expect(page).toHaveURL(/after=\d+/);
  await expect(cards(page)).toHaveCount(20);
  await page.context().close();
});
