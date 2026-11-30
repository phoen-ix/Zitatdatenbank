import { readFileSync } from 'node:fs';

import {
  addQuotes,
  ADMIN_STATE,
  badges,
  expect,
  heading,
  main,
  pageNav,
  postsOf,
  row,
  test,
  toast,
  total,
  uid,
} from './support';

/* The admin's quote and tag management (German UI). Settings, themes and
 * backups change the whole site: global.spec.ts. */

test.use({ storageState: ADMIN_STATE });

test('the dashboard counts quotes, authors and tags and links to every admin page', async ({ page }) => {
  const w = uid();
  await addQuotes([{ text: `Recent ${w}` }]);
  await page.goto('/admin');
  await heading(page, 'Admin-Dashboard');
  for (const label of ['Zitate gesamt', 'Autoren', 'Tags']) expect(await total(page, label)).toBeGreaterThan(0);
  await page.getByRole('link', { name: new RegExp(`Recent ${w}`) }).click();
  await heading(page, /^Zitat bearbeiten #\d+/);
  for (const [link, title] of [
    ['Zitat hinzufügen', 'Zitat hinzufügen'],
    ['Zitate verwalten', 'Zitate verwalten'],
    ['Tags verwalten', 'Tags verwalten'],
    ['Einstellungen', 'Einstellungen'],
    ['Backup', 'Backup'],
    ['Import & Export', 'Import & Export'],
  ] as const) {
    await page.goto('/admin');
    await page.getByRole('link', { name: link, exact: true }).click();
    await heading(page, title);
  }
  await page.getByRole('link', { name: 'Verwaltung' }).click();
  await heading(page, 'Admin-Dashboard');
});

test.describe('quotes', () => {
  test('add a quote with author and tags; it shows in the list and on the site', async ({ page }) => {
    const w = uid();
    await page.goto('/admin/quotes');
    await page.getByRole('link', { name: 'Zitat hinzufügen' }).click();
    await heading(page, 'Zitat hinzufügen');
    await page.getByLabel('Zitattext').fill(`Added in the form ${w}`);
    await page.getByLabel('Autor').fill(`Former ${w}`);
    await page.getByLabel('Fundstelle').fill(`Collected Forms ${w}, p. 12`);
    await page.getByLabel('Sprache').selectOption('en');
    await page.getByLabel('Tags').fill(` one-${w},two-${w} , one-${w},, `);
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page).toHaveURL(/\/admin\/quotes$/);
    await expect(toast(page)).toContainText('Gespeichert.');
    const r = row(page, `Added in the form ${w}`);
    await expect(r).toContainText(`Former ${w}`);
    await expect(r.locator('.tag')).toHaveText([`one-${w}`, `two-${w}`]);
    const id = (await r.locator('td').first().innerText()).trim();
    await page.goto(`/quote/${id}`);
    await expect(page.locator('.quote-text')).toHaveText(`Added in the form ${w}`);
    await expect(page.locator('.quote-text')).toHaveAttribute('lang', 'en');
    await expect(page.locator('.quote figcaption')).toHaveText(`— Former ${w}, Collected Forms ${w}, p. 12`);
    await expect(badges(page)).toHaveText([`one-${w}`, `two-${w}`]);
  });

  test('a quote needs its text: empty is blocked, blank is refused and the form keeps the rest', async ({ page }) => {
    const w = uid();
    await page.goto('/admin/quotes/add');
    await page.getByLabel('Autor').fill(`Kept ${w}`);
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByLabel('Zitattext')).toHaveJSProperty('validity.valueMissing', true);
    await expect(page).toHaveURL(/\/admin\/quotes\/add$/);

    await page.getByLabel('Zitattext').fill('   ');
    await page.getByLabel('Tags').fill(`kept-${w}`);
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(toast(page)).toContainText('Der Zitattext fehlt.');
    await expect(page.getByLabel('Autor')).toHaveValue(`Kept ${w}`);
    await expect(page.getByLabel('Tags')).toHaveValue(`kept-${w}`);
    await page.goto('/admin/tags?q=' + `kept-${w}`);
    await expect(page.locator('tbody tr')).toHaveCount(0); // nothing was saved, not even the tag
  });

  test('edit a quote: new text, author and tags; a blank text keeps the old one', async ({ page }) => {
    const w = uid();
    const [id] = await addQuotes([
      { text: `Before ${w}`, author: `Old ${w}`, tags: `keep-${w}, drop-${w}`, citation: `Old work ${w}` },
    ]);
    await page.goto(`/admin/quotes?q=${w}`);
    await row(page, `Before ${w}`).getByRole('link', { name: 'Bearbeiten' }).click();
    await heading(page, `Zitat bearbeiten #${id}`);
    await expect(page.getByLabel('Tags')).toHaveValue(`drop-${w}, keep-${w}`); // by name
    await expect(page.getByLabel('Fundstelle')).toHaveValue(`Old work ${w}`);

    await page.getByLabel('Zitattext').fill(' ');
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(toast(page)).toContainText('Der Zitattext fehlt.');

    await page.getByLabel('Zitattext').fill(`After ${w}`);
    await page.getByLabel('Autor').fill(`New ${w}`);
    await page.getByLabel('Fundstelle').fill('');
    await page.getByLabel('Tags').fill(`keep-${w}, add-${w}`);
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(toast(page)).toContainText('Gespeichert.');
    await page.goto(`/quote/${id}`);
    await expect(page.locator('.quote-text')).toHaveText(`After ${w}`);
    await expect(page.locator('.quote figcaption')).toHaveText(`— New ${w}`); // the emptied field took the old work away
    await expect(badges(page)).toHaveText([`add-${w}`, `keep-${w}`]);
  });

  test('fields cleared before a refused edit stay cleared, and the next save keeps them so', async ({ page }) => {
    const w = uid();
    const [id] = await addQuotes([{ text: `Full ${w}`, author: `Gone ${w}`, tags: `gone-${w}` }]);
    await page.goto(`/admin/quotes/${id}/edit`);
    await page.getByLabel('Zitattext').fill(' ');
    await page.getByLabel('Autor').fill('');
    await page.getByLabel('Tags').fill('');
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(toast(page)).toContainText('Der Zitattext fehlt.');
    await expect(page.getByLabel('Autor')).toHaveValue(''); // not the stored author again
    await expect(page.getByLabel('Tags')).toHaveValue('');
    await page.getByLabel('Zitattext').fill(`Bare ${w}`);
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(toast(page)).toContainText('Gespeichert.');
    await page.goto(`/quote/${id}`);
    await expect(page.locator('.quote-text')).toHaveText(`Bare ${w}`);
    await expect(page.locator('.quote-author')).toHaveText('Unbekannt');
    await expect(badges(page)).toHaveCount(0);
  });

  test('"Abbrechen" leaves a quote as it was', async ({ page }) => {
    const w = uid();
    const [id] = await addQuotes([{ text: `Untouched ${w}` }]);
    await page.goto(`/admin/quotes/${id}/edit`);
    await page.getByLabel('Zitattext').fill(`Changed ${w}`);
    await page.getByRole('link', { name: 'Abbrechen' }).click();
    await heading(page, 'Zitate verwalten');
    await page.goto(`/quote/${id}`);
    await expect(page.locator('.quote-text')).toHaveText(`Untouched ${w}`);
  });

  test('delete a quote after one confirmation; dismissing it keeps the quote', async ({ page }) => {
    const w = uid();
    const [id] = await addQuotes([{ text: `Doomed ${w}` }]);
    await page.goto(`/admin/quotes?q=${w}`);
    const dialogs: string[] = [];
    page.on('dialog', (d) => {
      dialogs.push(d.message());
      return dialogs.length === 1 ? d.dismiss() : d.accept();
    });
    const posted = postsOf(page);
    await row(page, w).getByRole('button', { name: 'Löschen' }).click();
    expect(posted).toEqual([]); // dismissed: the form sent nothing
    await expect(row(page, w)).toBeVisible();
    expect(dialogs).toEqual(['Wirklich löschen?']);

    await row(page, w).getByRole('button', { name: 'Löschen' }).click();
    await expect(toast(page)).toContainText('Zitat gelöscht.');
    expect(dialogs).toHaveLength(2); // once per click
    expect((await page.goto(`/quote/${id}`))!.status()).toBe(404);
  });

  test('the admin search finds the words of a text, offers the authors and tags of that name, and pages 50 at a time', async ({
    page,
  }) => {
    const w = uid();
    const t = uid();
    await addQuotes([
      ...Array.from({ length: 51 }, (_, i) => ({ text: `Bulk ${i} ${w}` })),
      { text: `By author ${uid()}`, author: `Bulk ${w}` },
      { text: `By tag ${uid()}`, tags: t },
    ]);
    await page.goto('/admin/quotes');
    const box = main(page).getByRole('searchbox');
    await box.fill(w);
    await main(page).getByRole('button', { name: 'Suchen' }).click();
    await expect(page).toHaveURL(new RegExp(`q=${w}`));
    await expect(page.locator('tbody tr')).toHaveCount(50);
    await expect(page.getByText(/^51 Treffer$/)).toBeVisible();
    const nav = pageNav(page);
    await expect(nav.getByRole('link')).toHaveText(['1', '2', /Weiter/]);
    await nav.getByRole('link', { name: '2', exact: true }).click();
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await expect(box).toHaveValue(w);

    // The author of that name is offered on the first page: their quotes are a click away.
    await nav.getByRole('link', { name: '1', exact: true }).click();
    await expect(page.locator('tbody tr')).toHaveCount(50);
    await page
      .getByRole('region', { name: 'Passende Autoren' })
      .getByRole('link', { name: new RegExp(`^Bulk ${w}`) })
      .click();
    await expect(page).toHaveURL(/author=\d+/);
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await expect(page.locator('tbody tr')).toContainText('By author');

    await box.fill(t);
    await main(page).getByRole('button', { name: 'Suchen' }).click();
    await expect(page).toHaveURL(new RegExp(`q=${t}`));
    await expect(page.locator('tbody tr')).toHaveCount(0);
    await page
      .getByRole('region', { name: 'Passende Tags' })
      .getByRole('link', { name: new RegExp(`^${t}`) })
      .click();
    await expect(page).toHaveURL(/tag=\d+/);
    await expect(page.locator('tbody tr')).toContainText(['By tag']);
  });

  test('all quotes page 50 at a time with Weiter and Zurück', async ({ page }) => {
    await page.goto('/admin/quotes');
    const ids = async () => (await page.locator('tbody tr td:first-child').allInnerTexts()).map(Number);
    await expect(page.getByText(/^[\d.]+ Zitate$/)).toBeVisible();
    const first = await ids();
    expect(first).toHaveLength(50);
    await pageNav(page)
      .getByRole('link', { name: /Weiter/ })
      .click();
    await expect(page).toHaveURL(/after=\d+/);
    await expect.poll(async () => Math.max(...(await ids()))).toBeLessThan(Math.min(...first));
    const second = await ids();
    await pageNav(page)
      .getByRole('link', { name: /Zurück/ })
      .click();
    await expect(page).toHaveURL(/before=\d+/);
    await expect.poll(async () => Math.min(...(await ids()))).toBeGreaterThan(Math.max(...second));
  });

  test('an unknown quote number sends the editor back to the list', async ({ page }) => {
    await page.goto('/admin/quotes/999999999/edit');
    await heading(page, 'Zitate verwalten');
    await expect(toast(page)).toContainText('Zitat nicht gefunden.');
  });

  test('ticked quotes get a tag, lose it again, and are removed together after one confirmation', async ({ page }) => {
    const w = uid();
    const ids = await addQuotes([
      { text: `Pick one ${w}` },
      { text: `Pick two ${w}`, tags: `old-${w}` },
      { text: `Leave ${w}` },
    ]);
    await page.goto(`/admin/quotes?q=${w}`);
    await expect(page.locator('tbody tr')).toHaveCount(3);
    const tick = async (...texts: string[]) => {
      for (const text of texts) await row(page, text).getByRole('checkbox').check();
    };
    const apply = page.getByRole('button', { name: 'Anwenden' });

    await apply.click(); // nothing ticked
    await expect(toast(page)).toContainText('Keine Zitate ausgewählt.');

    await tick(`Pick one ${w}`, `Pick two ${w}`);
    await page.getByLabel('Aktion für die Auswahl').selectOption({ label: 'Tag vergeben' });
    await page.getByLabel('Tag für die Auswahl').fill(`new-${w}`);
    await apply.click();
    await expect(toast(page)).toContainText('Geänderte Zitate: 2');
    await expect(row(page, `Pick one ${w}`).locator('.tag')).toHaveText([`new-${w}`]);
    await expect(row(page, `Pick two ${w}`).locator('.tag')).toHaveText([`new-${w}`, `old-${w}`]);
    await expect(row(page, `Leave ${w}`).locator('.tag')).toHaveCount(0);
    await expect(main(page).getByRole('searchbox')).toHaveValue(w); // the list as it was left

    await tick(`Pick one ${w}`, `Pick two ${w}`, `Leave ${w}`);
    await page.getByLabel('Aktion für die Auswahl').selectOption({ label: 'Tag wegnehmen' });
    await page.getByLabel('Tag für die Auswahl').fill(`old-${w}`);
    await apply.click();
    await expect(toast(page)).toContainText('Geänderte Zitate: 1'); // only one had it
    await expect(row(page, `Pick two ${w}`).locator('.tag')).toHaveText([`new-${w}`]);

    await page.getByRole('checkbox', { name: 'Alle auf dieser Seite auswählen' }).check();
    await expect(page.locator('tbody').getByRole('checkbox', { checked: true })).toHaveCount(3);
    await row(page, `Leave ${w}`).getByRole('checkbox').uncheck();
    await page.getByLabel('Aktion für die Auswahl').selectOption({ label: 'Auswahl entfernen' });
    await expect(page.getByLabel('Tag für die Auswahl')).toBeHidden(); // removing needs no tag
    const dialogs: string[] = [];
    page.on('dialog', (d) => {
      dialogs.push(d.message());
      return dialogs.length === 1 ? d.dismiss() : d.accept();
    });
    const posted = postsOf(page);
    await apply.click();
    expect(posted).toEqual([]); // dismissed
    await apply.click();
    await expect(toast(page)).toContainText('Geänderte Zitate: 2');
    expect(dialogs).toEqual(Array(2).fill('Die ausgewählten Zitate wirklich entfernen?'));
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await expect(row(page, `Leave ${w}`)).toBeVisible();
    // The form starts over: the first action again, with its tag field.
    await expect(page.getByLabel('Aktion für die Auswahl')).toHaveValue('add_tag');
    await expect(page.getByLabel('Tag für die Auswahl')).toBeVisible();
    for (const [id, status] of [
      [ids[0], 404],
      [ids[1], 404],
      [ids[2], 200],
    ]) {
      expect((await page.request.get(`/quote/${id}`)).status()).toBe(status);
    }
  });
});

test.describe('tags', () => {
  test('add a tag; a duplicate is refused; the filter finds it; delete it', async ({ page }) => {
    const name = `tag-${uid()}`;
    await page.goto('/admin/tags');
    await page.getByLabel('Tag-Name').fill(name);
    await page.getByRole('button', { name: 'Tag hinzufügen' }).click();
    await expect(toast(page)).toContainText('Gespeichert.');
    await page.getByLabel('Tag-Name').fill(name.toUpperCase());
    await page.getByRole('button', { name: 'Tag hinzufügen' }).click();
    await expect(toast(page)).toContainText('Tag existiert bereits.');
    await expect(page.getByLabel('Tag-Name')).toHaveValue(name.toUpperCase()); // refused: as typed

    await page.getByPlaceholder('Tags suchen...').fill(name);
    await main(page).getByRole('button', { name: 'Suchen' }).click();
    await expect(page.getByText(/^1 Tags$/)).toBeVisible();
    await expect(row(page, name).locator('td').nth(2)).toHaveText('0');

    page.once('dialog', (d) => d.accept());
    await row(page, name).getByRole('button', { name: 'Löschen' }).click();
    await expect(toast(page)).toContainText('Tag gelöscht.');
    await page.goto(`/admin/tags?q=${name}`);
    await expect(page.locator('tbody tr')).toHaveCount(0);
  });

  test('deleting a tag in use takes it off its quotes', async ({ page }) => {
    const w = uid();
    const [id] = await addQuotes([{ text: `Tagged ${w}`, tags: `gone-${w}, stays-${w}` }]);
    await page.goto(`/admin/tags?q=${w}`);
    await expect(row(page, `gone-${w}`).locator('td').nth(2)).toHaveText('1');
    page.once('dialog', (d) => d.accept());
    await row(page, `gone-${w}`).getByRole('button', { name: 'Löschen' }).click();
    await expect(toast(page)).toContainText('Tag gelöscht.');
    await page.goto(`/quote/${id}`);
    await expect(badges(page)).toHaveText([`stays-${w}`]);
  });

  test('a renamed tag keeps its quotes and its address; a name another tag has is refused', async ({ page }) => {
    const w = uid();
    const [id] = await addQuotes([{ text: `Renamed tag ${w}`, tags: `typo-${w}, taken-${w}` }]);
    await page.goto(`/quote/${id}`);
    await badges(page)
      .filter({ hasText: `typo-${w}` })
      .click();
    await heading(page, `Tag: typo-${w}`);
    const address = page.url();

    await page.goto(`/admin/tags?q=${w}`);
    await row(page, `typo-${w}`).getByRole('link', { name: 'Bearbeiten' }).click();
    await heading(page, `Tag bearbeiten: typo-${w}`);
    await page.getByLabel('Tag-Name').fill(`TAKEN-${w}`);
    await page.getByRole('button', { name: 'Umbenennen' }).click();
    await expect(toast(page)).toContainText('Tag existiert bereits.');
    await page.getByLabel('Tag-Name').fill(`right-${w}`);
    await page.getByRole('button', { name: 'Umbenennen' }).click();
    await expect(toast(page)).toContainText('Gespeichert.');
    await expect(page.getByPlaceholder('Tags suchen...')).toHaveValue(w); // back on the filtered list
    await expect(row(page, `right-${w}`).locator('td').nth(2)).toHaveText('1');
    await expect(row(page, `typo-${w}`)).toHaveCount(0);

    await page.goto(address); // the old address: it moves to the new name's
    await heading(page, `Tag: right-${w}`);
    await expect(page).toHaveURL(new RegExp(`/tags/\\d+-right-${w}$`));
    await expect(page.locator('.quote-text')).toHaveText(`Renamed tag ${w}`);
  });

  test('merging a tag into another moves its quotes there and removes it, after a confirmation', async ({ page }) => {
    const w = uid();
    const [both, onlyOld, onlyNew] = await addQuotes([
      { text: `Both ${w}`, tags: `humour-${w}, humor-${w}` },
      { text: `Only old ${w}`, tags: `humour-${w}` },
      { text: `Only new ${w}`, tags: `humor-${w}` },
    ]);
    await page.goto(`/admin/tags?q=humour-${w}`);
    await row(page, `humour-${w}`).getByRole('link', { name: 'Bearbeiten' }).click();
    const dialogs: string[] = [];
    page.on('dialog', (d) => {
      dialogs.push(d.message());
      return dialogs.length === 1 ? d.dismiss() : d.accept();
    });
    const posted = postsOf(page);
    await page.getByLabel('Zusammenführen mit').fill(`HUMOR-${w}`); // found whatever its case
    await page.getByRole('button', { name: 'Zusammenführen' }).click();
    expect(posted).toEqual([]); // dismissed
    await page.getByRole('button', { name: 'Zusammenführen' }).click();
    await expect(toast(page)).toContainText('Tags zusammengeführt.');
    expect(dialogs).toEqual(Array(2).fill('Wirklich zusammenführen? Das lässt sich nicht rückgängig machen.'));

    await page.goto(`/admin/tags?q=${w}`);
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await expect(row(page, `humor-${w}`).locator('td').nth(2)).toHaveText('3');
    for (const id of [both, onlyOld, onlyNew]) {
      await page.goto(`/quote/${id}`);
      await expect(badges(page)).toHaveText([`humor-${w}`]);
    }

    await page.goto(`/admin/tags?q=humor-${w}`);
    await row(page, `humor-${w}`).getByRole('link', { name: 'Bearbeiten' }).click();
    for (const target of [`no-such-${w}`, `humor-${w}`]) {
      // a tag that does not exist, and the tag itself
      await page.getByLabel('Zusammenführen mit').fill(target);
      await page.getByRole('button', { name: 'Zusammenführen' }).click();
      await expect(toast(page)).toContainText('Tag nicht gefunden.');
      await page.locator('.toast').getByRole('button', { name: 'Schließen' }).click(); // the next answer is its own
      await expect(page.locator('.toast')).toHaveCount(0);
    }
    await page.goto(`/admin/tags?q=${w}`);
    await expect(row(page, `humor-${w}`).locator('td').nth(2)).toHaveText('3'); // neither attempt changed it
  });

  test('over-long tag names and authors are cut to their column size, not a server error', async ({ page }) => {
    const w = uid();
    const long = `long-${w}-`.padEnd(250, 'x');
    await page.goto('/admin/tags');
    await page.getByLabel('Tag-Name').fill(long);
    await expect(page.getByLabel('Tag-Name')).toHaveValue(long.slice(0, 200)); // maxlength
    await page.getByRole('button', { name: 'Tag hinzufügen' }).click();
    await expect(toast(page)).toContainText('Gespeichert.');
    await page.goto(`/admin/tags?q=${w}`);
    await expect(row(page, w).locator('td').nth(1)).toHaveText(long.slice(0, 200));

    // Without the browser's maxlength (the API as the form's action calls it): tags and author.
    const tag = `t${w}`.padEnd(250, 'y');
    const [id] = await addQuotes([{ text: `Long ${w}`, author: 'A'.repeat(600), tags: tag }]);
    await page.goto(`/quote/${id}`);
    await expect(page.locator('.quote-author')).toHaveText('A'.repeat(200));
    await expect(badges(page)).toHaveText(tag.slice(0, 200));
  });

  test('the tag list pages 50 at a time', async ({ page }) => {
    await page.goto('/admin/tags');
    await expect(page.locator('tbody tr')).toHaveCount(50);
    const nav = pageNav(page);
    await nav.getByRole('link', { name: '2', exact: true }).click();
    await expect(page).toHaveURL(/page=2/);
    await expect(nav.getByRole('link', { name: '2', exact: true })).toHaveAttribute('aria-current', 'page');
    await nav.getByRole('link', { name: /Zurück/ }).click();
    await expect(nav.getByRole('link', { name: '1', exact: true })).toHaveAttribute('aria-current', 'page');
  });
});

test.describe('import and export', () => {
  test('an uploaded CSV becomes quotes with the language, source and tags chosen; the export holds them', async ({
    page,
  }) => {
    const w = uid();
    const csv = [
      'quote,author,category',
      `"Imported one ${w}, with a comma","Importer ${w}","csv-${w}, extra-${w}"`,
      `"Imported two ${w} // second line",,`,
    ].join('\n');
    await page.goto('/admin/import');
    await heading(page, 'Import & Export');
    await page
      .getByLabel('CSV-Datei')
      .setInputFiles({ name: 'quotes.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await page.getByLabel('Sprache').selectOption('en');
    await page.getByLabel('Quelle').fill(`Collection ${w}`);
    await page.getByLabel('Tags für alle importierten Zitate').fill(`batch-${w}`);
    await page.getByRole('button', { name: 'Importieren' }).click();
    await expect(toast(page)).toContainText('Zitate importiert: 2');

    await page.goto(`/admin/quotes?q=${w}`);
    await expect(page.locator('tbody tr')).toHaveCount(2);
    await expect(row(page, 'Imported one').locator('.tag')).toHaveText([`batch-${w}`, `csv-${w}`, `extra-${w}`]);
    await expect(row(page, 'Imported one')).toContainText(`Importer ${w}`);
    await row(page, 'Imported two').getByRole('link', { name: 'Bearbeiten' }).click();
    await expect(page.getByLabel('Sprache')).toHaveValue('en');
    const id = page.url().match(/quotes\/(\d+)\/edit/)![1];
    await page.goto(`/quote/${id}`);
    await expect(page.getByText(`Quelle: Collection ${w}`)).toBeVisible();
    await expect(page.locator('.quote-text br')).toHaveCount(1);

    await page.goto('/admin/import');
    const download = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Alle Zitate als CSV herunterladen' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^zitate_\d{4}_\d\d_\d\d\.csv$/);
    const exported = readFileSync(await file.path(), 'utf8');
    expect(exported.split('\n')[0]!.trim()).toBe('quote,author,category,language,source,citation');
    expect(exported).toContain(
      `"Imported one ${w}, with a comma",Importer ${w},"batch-${w}, csv-${w}, extra-${w}",en,Collection ${w},\r\n`,
    );
    expect(exported).toContain(`Imported two ${w} // second line,,batch-${w},en,Collection ${w},\r\n`);
  });

  test('a file that is no CSV, or none at all, is refused with a message', async ({ page }) => {
    await page.goto('/admin/import');
    await page.getByRole('button', { name: 'Importieren' }).click();
    await expect(page.getByLabel('CSV-Datei')).toHaveJSProperty('validity.valueMissing', true);
    await page
      .getByLabel('CSV-Datei')
      .setInputFiles({ name: 'photo.csv', mimeType: 'text/csv', buffer: Buffer.from([0xff, 0xfe, 0x00, 0x41]) });
    await page.getByRole('button', { name: 'Importieren' }).click();
    await expect(toast(page)).toContainText('Die Datei konnte nicht gelesen werden.');

    // The form is still good for the right file, on the same page.
    const w = uid();
    await page
      .getByLabel('CSV-Datei')
      .setInputFiles({
        name: 'right.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(`quote,author,category\nAfter the refusal ${w},,\n`),
      });
    await page.getByRole('button', { name: 'Importieren' }).click();
    await expect(toast(page)).toContainText('Zitate importiert: 1');
    await page.goto(`/admin/quotes?q=${w}`);
    await expect(page.locator('tbody tr')).toHaveCount(1);
  });
});

test('a toast closes with its button and on its own after six seconds', async ({ page }) => {
  await page.clock.install();
  await page.goto('/admin/quotes/999999999/edit');
  const t = page.locator('.toast');
  await expect(t).toBeVisible();
  await page.clock.runFor(6_500);
  await expect(t).toBeHidden();
  await page.goto('/admin/quotes/999999999/edit');
  await expect(t).toBeVisible();
  await t.getByRole('button', { name: 'Schließen' }).click();
  await expect(t).toBeHidden();
});
