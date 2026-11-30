import type { Page } from '@playwright/test';

import {
  THE_ADMIN,
  asApiClient,
  badges,
  cards,
  expect,
  given,
  heading,
  keptRows,
  main,
  pageNav,
  row,
  searchSite,
  test,
  toast,
  uid,
} from './lib';

/* Quotes, from the admin's hand to a visitor's screen and an API client, a
 * link from one visitor to another, and a file from one import to the next
 * (COVERAGE.c.md, U1-U5, U11-U14). The admin signs in through the form in a
 * browser of their own; the visitor reads the quote where a visitor reads it,
 * after the admin acted. */

/** The admin finds quotes by a word in "Zitate verwalten". */
async function findInAdminList(admin: Page, word: string): Promise<void> {
  await admin.getByRole('link', { name: 'Zitate verwalten', exact: true }).first().click();
  await heading(admin, 'Zitate verwalten');
  await main(admin).getByRole('searchbox').fill(word);
  await main(admin).getByRole('button', { name: 'Suchen' }).click();
  await expect(row(admin, word)).toHaveCount(1);
}

test('U1 a quote the admin adds in the form is found by a visitor and served to an API client', async ({
  browserOf,
}) => {
  const w = uid();
  const admin = await browserOf(THE_ADMIN);
  await admin.getByRole('link', { name: 'Zitat hinzufügen', exact: true }).first().click();
  await heading(admin, 'Zitat hinzufügen');
  await admin.getByLabel('Zitattext').fill(`Handed over ${w}`);
  await admin.getByLabel('Autor').fill(`Giver ${w}`);
  await admin.getByLabel('Fundstelle').fill(`Letters ${w}, p. 4`);
  await admin.getByLabel('Tags').fill(`given-${w}, second-${w}`);
  await admin.getByRole('button', { name: 'Speichern' }).click();
  await expect(toast(admin)).toContainText('Gespeichert.');

  const visitor = await browserOf();
  await visitor.goto('/');
  await searchSite(visitor, w);
  await heading(visitor, `Suchergebnisse für "${w}"`);
  await cards(visitor)
    .filter({ hasText: `Handed over ${w}` })
    .getByRole('link', { name: 'Zitatdetails' })
    .click();
  await expect(visitor).toHaveURL(/\/quote\/\d+$/);
  await expect(visitor.locator('.quote-text')).toHaveText(`Handed over ${w}`);
  await expect(visitor.locator('.quote figcaption')).toHaveText(`— Giver ${w}, Letters ${w}, p. 4`);
  await expect(badges(visitor)).toHaveText([`given-${w}`, `second-${w}`]);

  const id = Number(new URL(visitor.url()).pathname.split('/').pop());
  expect(await asApiClient(`/api/v1/quotes/${id}`)).toMatchObject({
    status: 200,
    json: {
      id,
      text: `Handed over ${w}`,
      language: 'de',
      citation: `Letters ${w}, p. 4`,
      author: { name: `Giver ${w}` },
      tags: [{ name: `given-${w}` }, { name: `second-${w}` }],
    },
  });
});

test('U2 an edit reaches the visitor who has the quote open, and the API', async ({ browserOf }) => {
  const w = uid();
  const [id] = await given.quotes([{ text: `Before ${w}`, author: `Old ${w}`, tags: `keep-${w}, drop-${w}` }]);
  const visitor = await browserOf();
  await visitor.goto(`/quote/${id}`);
  await expect(visitor.locator('.quote-text')).toHaveText(`Before ${w}`);

  const admin = await browserOf(THE_ADMIN);
  await findInAdminList(admin, w);
  await row(admin, w).getByRole('link', { name: 'Bearbeiten' }).click();
  await heading(admin, `Zitat bearbeiten #${id}`);
  await admin.getByLabel('Zitattext').fill(`After ${w}`);
  await admin.getByLabel('Autor').fill(`New ${w}`);
  await admin.getByLabel('Tags').fill(`keep-${w}, add-${w}`);
  await admin.getByRole('button', { name: 'Speichern' }).click();
  await expect(toast(admin)).toContainText('Gespeichert.');

  await visitor.reload();
  await expect(visitor.locator('.quote-text')).toHaveText(`After ${w}`);
  await expect(visitor.locator('.quote-author')).toHaveText(`New ${w}`);
  await expect(badges(visitor)).toHaveText([`add-${w}`, `keep-${w}`]);
  await visitor.getByRole('link', { name: `New ${w}` }).click(); // the new author's quotes
  await heading(visitor, `Autor: New ${w}`);
  await expect(cards(visitor)).toHaveCount(1);
  await expect(cards(visitor)).toContainText(`After ${w}`);
  expect(await asApiClient(`/api/v1/quotes/${id}`)).toMatchObject({
    status: 200,
    json: { id, text: `After ${w}`, author: { name: `New ${w}` }, tags: [{ name: `add-${w}` }, { name: `keep-${w}` }] },
  });
});

test('U3 a quote the admin deletes is gone for the visitor who has it open, and for the API', async ({ browserOf }) => {
  const w = uid();
  const [id] = await given.quotes([{ text: `Doomed ${w}` }]);
  const visitor = await browserOf();
  await visitor.goto(`/quote/${id}`);
  await expect(visitor.locator('.quote-text')).toHaveText(`Doomed ${w}`);

  const admin = await browserOf(THE_ADMIN);
  await findInAdminList(admin, w);
  admin.once('dialog', (d) => d.accept());
  await row(admin, w).getByRole('button', { name: 'Löschen' }).click();
  await expect(toast(admin)).toContainText('Zitat gelöscht.');

  expect((await visitor.reload())!.status()).toBe(404);
  await expect(visitor.getByText('Zitat nicht gefunden.')).toBeVisible();
  expect(await asApiClient(`/api/v1/quotes/${id}`)).toEqual({ status: 404, json: { error: 'not_found' } });
});

test("U4 a tag the admin deletes leaves the visitor's tag page and the quote", async ({ browserOf }) => {
  const w = uid();
  const [id] = await given.quotes([{ text: `Tagged ${w}`, tags: `gone-${w}, stays-${w}` }]);
  const visitor = await browserOf();
  await visitor.goto(`/quote/${id}`);
  await badges(visitor)
    .filter({ hasText: `gone-${w}` })
    .click();
  await heading(visitor, `Tag: gone-${w}`);
  await expect(cards(visitor)).toHaveCount(1);
  await expect(cards(visitor)).toContainText(`Tagged ${w}`);

  const admin = await browserOf(THE_ADMIN);
  await admin.getByRole('link', { name: 'Tags verwalten', exact: true }).first().click();
  await heading(admin, 'Tags verwalten');
  await admin.getByPlaceholder('Tags suchen...').fill(w);
  await main(admin).getByRole('button', { name: 'Suchen' }).click();
  admin.once('dialog', (d) => d.accept());
  await row(admin, `gone-${w}`).getByRole('button', { name: 'Löschen' }).click();
  await expect(toast(admin)).toContainText('Tag gelöscht.');

  expect((await visitor.reload())!.status()).toBe(404); // the tag's page went with the tag
  await expect(visitor.getByText('Seite nicht gefunden.')).toBeVisible();
  await visitor.goto(`/quote/${id}`);
  await expect(visitor.locator('.quote-text')).toHaveText(`Tagged ${w}`);
  await expect(badges(visitor)).toHaveText([`stays-${w}`]);
  expect(await asApiClient(`/api/v1/quotes/${id}`)).toMatchObject({
    status: 200,
    json: { tags: [{ name: `stays-${w}` }] },
  });
});

test('U5 a link one visitor copies shows another visitor the same list page and the same quote', async ({
  browserOf,
}) => {
  const w = uid();
  const letters = 'ABCDEFGHIJKLMNOPQRSTUV'; // 22 quotes: two pages of 20, oldest first
  const ids = await given.quotes(
    [...letters].map((l) => ({ text: `Shared ${l} ${w}`, author: `${l} Author ${w}`, tags: `shared-${w}` })),
  );
  const one = await browserOf();
  await one.goto(`/quote/${ids[0]}`);
  await badges(one).click();
  await heading(one, `Tag: shared-${w}`);
  await one.getByRole('combobox', { name: 'Sortieren nach' }).selectOption('oldest');
  await expect(one).toHaveURL(/sort=oldest/);
  await pageNav(one)
    .getByRole('link', { name: /Weiter/ })
    .click();
  await expect(one).toHaveURL(/after=\d+/);
  const texts = [`Shared U ${w}`, `Shared V ${w}`];
  await expect(one.locator('.main-content .quote-text')).toHaveText(texts);

  const other = await browserOf();
  await other.goto(one.url());
  await expect(other.locator('.main-content .quote-text')).toHaveText(texts);
  await expect(other.getByRole('combobox', { name: 'Sortieren nach' })).toHaveValue('oldest');

  await cards(one)
    .filter({ hasText: `Shared V ${w}` })
    .getByRole('link', { name: 'Zitatdetails' })
    .click();
  await expect(one).toHaveURL(/\/quote\/\d+$/);
  await other.goto(one.url());
  await expect(other.locator('.quote-text')).toHaveText(`Shared V ${w}`);
  await expect(other.locator('.quote-author')).toHaveText(`V Author ${w}`);
});

/** The visitor searches for `word` and opens the one quote that holds `text`. */
async function findAsVisitor(visitor: Page, word: string, text: string): Promise<void> {
  await visitor.goto('/');
  await searchSite(visitor, word);
  await heading(visitor, `Suchergebnisse für "${word}"`);
  await cards(visitor).filter({ hasText: text }).getByRole('link', { name: 'Zitatdetails' }).click();
  await expect(visitor).toHaveURL(/\/quote\/\d+$/);
}

test("U11 a quote a visitor saved shows the admin's edit on the saved list, and leaves it once the admin deletes the quote", async ({
  browserOf,
}) => {
  const w = uid();
  const [id] = await given.quotes([{ text: `Saved ${w}`, author: `Keeper ${w}` }]);
  const visitor = await browserOf();
  await visitor.goto(`/quote/${id}`);
  await visitor.getByRole('button', { name: 'Merken' }).click();
  await visitor.getByRole('link', { name: 'Favoriten', exact: true }).click();
  await heading(visitor, 'Gemerkte Zitate');
  const saved = visitor.locator('.main-content .quote-text');
  await expect(saved).toHaveText([`Saved ${w}`]);

  const admin = await browserOf(THE_ADMIN);
  await findInAdminList(admin, w);
  await row(admin, w).getByRole('link', { name: 'Bearbeiten' }).click();
  await heading(admin, `Zitat bearbeiten #${id}`);
  await admin.getByLabel('Zitattext').fill(`Edited ${w}`);
  await admin.getByRole('button', { name: 'Speichern' }).click();
  await expect(toast(admin)).toContainText('Gespeichert.');
  await visitor.reload();
  await expect(saved).toHaveText([`Edited ${w}`]);

  admin.once('dialog', (d) => d.accept());
  await row(admin, w).getByRole('button', { name: 'Löschen' }).click();
  await expect(toast(admin)).toContainText('Zitat gelöscht.');
  await visitor.reload();
  await expect(visitor.getByText('Noch nichts gemerkt.')).toBeVisible();
});

test("U12 a tag the admin renames, then merges into another, is what the visitor finds on the tag's page and on the quote", async ({
  browserOf,
}) => {
  const w = uid();
  const [id] = await given.quotes([
    { text: `Mistagged ${w}`, tags: `typo-${w}` },
    { text: `Well tagged ${w}`, tags: `main-${w}` },
  ]);
  const visitor = await browserOf();
  await visitor.goto(`/quote/${id}`);
  await badges(visitor).click();
  await heading(visitor, `Tag: typo-${w}`);

  const admin = await browserOf(THE_ADMIN);
  const editTag = async (name: string) => {
    await admin.getByPlaceholder('Tags suchen...').fill(w);
    await main(admin).getByRole('button', { name: 'Suchen' }).click();
    await row(admin, name).getByRole('link', { name: 'Bearbeiten' }).click();
    await heading(admin, `Tag bearbeiten: ${name}`);
  };
  await admin.getByRole('link', { name: 'Tags verwalten', exact: true }).first().click();
  await heading(admin, 'Tags verwalten');
  await editTag(`typo-${w}`);
  await admin.getByLabel('Tag-Name').fill(`right-${w}`);
  await admin.getByRole('button', { name: 'Umbenennen' }).click();
  await expect(toast(admin)).toContainText('Gespeichert.');

  await visitor.reload(); // the address the visitor has is the old name's: it moves to the new one
  await heading(visitor, `Tag: right-${w}`);
  await expect(visitor).toHaveURL(new RegExp(`-right-${w}$`));
  await expect(cards(visitor)).toContainText([`Mistagged ${w}`]);

  await editTag(`right-${w}`);
  admin.once('dialog', (d) => d.accept());
  await admin.getByLabel('Zusammenführen mit').fill(`main-${w}`);
  await admin.getByRole('button', { name: 'Zusammenführen' }).click();
  await expect(toast(admin)).toContainText('Tags zusammengeführt.');

  expect((await visitor.reload())!.status()).toBe(404); // that tag is no more
  await visitor.goto(`/quote/${id}`);
  await expect(badges(visitor)).toHaveText([`main-${w}`]);
  await badges(visitor).click();
  await heading(visitor, `Tag: main-${w}`);
  await expect(visitor.locator('.main-content .quote-text')).toHaveText([`Well tagged ${w}`, `Mistagged ${w}`]);
  expect(await asApiClient(`/api/v1/quotes/${id}`)).toMatchObject({
    status: 200,
    json: { tags: [{ name: `main-${w}`, quote_count: 2 }] },
  });
});

/** The admin imports a CSV file on "Import & Export". */
async function importCsv(
  admin: Page,
  file: { name: string; mimeType: string; buffer: Buffer },
  language: 'de' | 'en',
  source = '',
): Promise<void> {
  await admin.getByRole('link', { name: 'Verwaltung' }).click();
  await heading(admin, 'Admin-Dashboard');
  await admin.getByRole('link', { name: 'Import & Export', exact: true }).first().click();
  await heading(admin, 'Import & Export');
  await admin.getByLabel('CSV-Datei').setInputFiles(file);
  await admin.getByLabel('Sprache').selectOption(language);
  await admin.getByLabel('Quelle').fill(source);
  await admin.getByRole('button', { name: 'Importieren' }).click();
}

test('U13 quotes the admin imports from a CSV file are found by a visitor and served to an API client', async ({
  browserOf,
}) => {
  const w = uid();
  const csv = `quote,author,category\n"Imported ${w}, for everyone","Importer ${w}","csv-${w}, more-${w}"\n`;
  const admin = await browserOf(THE_ADMIN);
  await importCsv(
    admin,
    { name: 'quotes.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) },
    'en',
    `Collection ${w}`,
  );
  await expect(toast(admin)).toContainText('Zitate importiert: 1');

  const visitor = await browserOf();
  await findAsVisitor(visitor, w, `Imported ${w}, for everyone`);
  await expect(visitor.locator('.quote-text')).toHaveText(`Imported ${w}, for everyone`);
  await expect(visitor.locator('.quote-text')).toHaveAttribute('lang', 'en');
  await expect(visitor.locator('.quote-author')).toHaveText(`Importer ${w}`);
  await expect(badges(visitor)).toHaveText([`csv-${w}`, `more-${w}`]);
  await expect(visitor.getByText(`Quelle: Collection ${w}`)).toBeVisible();
  const id = Number(new URL(visitor.url()).pathname.split('/').pop());
  expect(await asApiClient(`/api/v1/quotes/${id}`)).toMatchObject({
    status: 200,
    json: {
      text: `Imported ${w}, for everyone`,
      language: 'en',
      source: `Collection ${w}`,
      author: { name: `Importer ${w}` },
    },
  });
});

test('U14 the rows the admin keeps of an export bring the quotes back as they were, once removed and imported again', async ({
  browserOf,
}) => {
  const w = uid();
  await given.quotes([
    {
      text: `Deutsch ${w}`,
      author: `Autorin, die Erste ${w}`,
      tags: `eins-${w}, zwei-${w}`,
      language: 'de',
      citation: `Briefe ${w}, S. 7`,
    },
  ]);
  const admin = await browserOf(THE_ADMIN);
  const english = `quote,author,category\nEnglish ${w},Writer ${w},three-${w}\n`;
  await importCsv(
    admin,
    { name: 'english.csv', mimeType: 'text/csv', buffer: Buffer.from(english) },
    'en',
    `Shelf ${w}`,
  );
  await expect(toast(admin)).toContainText('Zitate importiert: 1');

  const [download] = await Promise.all([
    admin.waitForEvent('download'),
    admin.getByRole('link', { name: 'Alle Zitate als CSV herunterladen' }).click(),
  ]);
  const kept = keptRows(await download.path(), w);

  await admin.getByRole('link', { name: 'Verwaltung' }).click();
  await heading(admin, 'Admin-Dashboard');
  await admin.getByRole('link', { name: 'Zitate verwalten', exact: true }).first().click();
  await heading(admin, 'Zitate verwalten');
  await main(admin).getByRole('searchbox').fill(w);
  await main(admin).getByRole('button', { name: 'Suchen' }).click();
  await expect(admin.locator('tbody tr')).toHaveCount(2);
  await admin.getByRole('checkbox', { name: 'Alle auf dieser Seite auswählen' }).check();
  await admin.getByLabel('Aktion für die Auswahl').selectOption({ label: 'Auswahl entfernen' });
  admin.once('dialog', (d) => d.accept());
  await admin.getByRole('button', { name: 'Anwenden' }).click();
  await expect(admin.getByText('Keine Zitate gefunden.')).toBeVisible(); // both are gone from the list of the search
  const visitor = await browserOf();

  // Imported as German, without a source: the file says both for each of its quotes.
  await importCsv(admin, kept, 'de');
  await expect(toast(admin)).toContainText('Zitate importiert: 2');
  await findAsVisitor(visitor, w, `English ${w}`);
  await expect(visitor.locator('.quote-text')).toHaveAttribute('lang', 'en');
  await expect(visitor.locator('.quote-author')).toHaveText(`Writer ${w}`);
  await expect(badges(visitor)).toHaveText([`three-${w}`]);
  await expect(visitor.getByText(`Quelle: Shelf ${w}`)).toBeVisible();
  await findAsVisitor(visitor, w, `Deutsch ${w}`);
  await expect(visitor.locator('.quote-text')).toHaveAttribute('lang', 'de');
  await expect(visitor.locator('.quote figcaption')).toHaveText(`— Autorin, die Erste ${w}, Briefe ${w}, S. 7`); // the comma is the author's
  await expect(badges(visitor)).toHaveText([`eins-${w}`, `zwei-${w}`]);
  await expect(visitor.getByText('Quelle:')).toHaveCount(0);
});

test("U15 a tag the admin gives to ticked quotes is on the visitor's quote and the tag's page; removed together, both quotes are gone for the visitor", async ({
  browserOf,
}) => {
  const w = uid();
  const [first, second] = await given.quotes([{ text: `Ticked one ${w}` }, { text: `Ticked two ${w}` }]);
  const visitor = await browserOf();
  await visitor.goto(`/quote/${first}`);
  await expect(badges(visitor)).toHaveCount(0);

  const admin = await browserOf(THE_ADMIN);
  await admin.getByRole('link', { name: 'Zitate verwalten', exact: true }).first().click();
  await heading(admin, 'Zitate verwalten');
  await main(admin).getByRole('searchbox').fill(w);
  await main(admin).getByRole('button', { name: 'Suchen' }).click();
  await expect(admin.locator('tbody tr')).toHaveCount(2);
  await admin.getByRole('checkbox', { name: 'Alle auf dieser Seite auswählen' }).check();
  await admin.getByLabel('Tag für die Auswahl').fill(`batch-${w}`);
  await admin.getByRole('button', { name: 'Anwenden' }).click();
  await expect(admin.locator('tbody .tag')).toHaveText([`batch-${w}`, `batch-${w}`]);

  await visitor.reload();
  await expect(badges(visitor)).toHaveText([`batch-${w}`]);
  await badges(visitor).click();
  await heading(visitor, `Tag: batch-${w}`);
  await expect(visitor.getByText(/^2 Zitate$/)).toBeVisible();
  await expect(visitor.locator('.main-content .quote-text')).toHaveText([`Ticked two ${w}`, `Ticked one ${w}`]);

  await admin.getByRole('checkbox', { name: 'Alle auf dieser Seite auswählen' }).check();
  await admin.getByLabel('Aktion für die Auswahl').selectOption({ label: 'Auswahl entfernen' });
  admin.once('dialog', (d) => d.accept());
  await admin.getByRole('button', { name: 'Anwenden' }).click();
  await expect(admin.getByText('Keine Zitate gefunden.')).toBeVisible(); // the list of the search is empty now

  await visitor.reload(); // the tag is still there, without quotes
  await expect(visitor.getByText('Keine Zitate gefunden.')).toBeVisible();
  for (const id of [first, second]) {
    expect((await visitor.goto(`/quote/${id}`))!.status()).toBe(404);
    expect((await asApiClient(`/api/v1/quotes/${id}`)).status).toBe(404);
  }
});
