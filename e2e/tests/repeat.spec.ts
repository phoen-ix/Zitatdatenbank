import {
  addQuotes,
  ADMIN_PASSWORD,
  ADMIN_STATE,
  expect,
  heading,
  main,
  newAdmin,
  randomQuote,
  row,
  searchSite,
  test,
  toast,
  uid,
} from './support';
import type { Page } from '@playwright/test';

/* The same thing done twice in a row, by mouse and keyboard alone. Every
 * other journey does each action once on a fresh page, which is how a
 * refused edit could put back the author the admin had just cleared: the
 * second save was never made. Here the SECOND use is the point, and nothing
 * happens between the two that a person would not do; a step added to make
 * one pass is the defect. Site-wide ones: repeat.global.spec.ts. */

test('"Neues Zitat" twice: a quote from the server each time', async ({ page }) => {
  await page.goto('/');
  for (const _ of [1, 2]) {
    const fresh = page.waitForResponse((r) => new URL(r.url()).pathname.endsWith('__data.json'));
    await page.getByRole('link', { name: 'Neues Zitat' }).click();
    expect((await fresh).status()).toBe(200);
    await expect(randomQuote(page).locator('.quote-text')).not.toBeEmpty();
  }
});

test('a second search from the results page shows only its own hits', async ({ page }) => {
  const [a, b] = [uid(), uid()];
  await addQuotes([{ text: `First find ${a}` }, { text: `Second find ${b}` }]);
  await page.goto('/');
  for (const [q, text] of [
    [a, `First find ${a}`],
    [b, `Second find ${b}`],
  ] as const) {
    await searchSite(page, q); // the navbar's field: the second time from the results of the first
    await heading(page, `Suchergebnisse für "${q}"`);
    await expect(page.locator('.quote-text')).toHaveText([text]);
  }
});

test('save, un-save and save again: the button and the saved list follow each time', async ({ page }) => {
  const w = uid();
  const [id] = await addQuotes([{ text: `Again ${w}` }]);
  await page.goto(`/quote/${id}`);
  for (const _ of [1, 2]) {
    await page.getByRole('button', { name: 'Merken' }).click();
    await expect(page.getByRole('button', { name: 'Gemerkt' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('link', { name: 'Favoriten', exact: true }).click();
    await heading(page, 'Gemerkte Zitate');
    await expect(page.locator('.main-content .quote-text')).toHaveText([`Again ${w}`]); // once, also the second time
    await page.locator('.main-content').getByRole('button', { name: 'Gemerkt' }).click();
    await expect(page.getByText('Noch nichts gemerkt.')).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('button', { name: 'Merken' })).toHaveAttribute('aria-pressed', 'false');
  }
});

test('sign in and out twice in the same browser', async ({ page }) => {
  const user = newAdmin(); // its own: a sign-out ends every session of the admin
  await page.goto('/');
  for (const _ of [1, 2]) {
    await page.getByRole('link', { name: 'Anmelden' }).click();
    await page.getByLabel('Benutzername').fill(user);
    await page.getByLabel('Passwort').fill(ADMIN_PASSWORD);
    await page.getByRole('button', { name: 'Anmelden' }).click();
    await heading(page, 'Admin-Dashboard');
    await page.getByRole('button', { name: 'Abmelden' }).click();
    await expect(randomQuote(page)).toBeVisible(); // the home page
  }
  await expect(page.getByRole('link', { name: 'Verwaltung' })).toBeHidden();
});

test.describe('admin', () => {
  test.use({ storageState: ADMIN_STATE });

  test('two quotes in a row through the form: the second form starts empty', async ({ page }) => {
    const w = uid();
    await page.goto('/admin/quotes');
    for (const n of ['one', 'two']) {
      await page.getByRole('link', { name: 'Zitat hinzufügen' }).click();
      await heading(page, 'Zitat hinzufügen');
      for (const field of ['Zitattext', 'Autor', 'Tags']) await expect(page.getByLabel(field)).toHaveValue('');
      await page.getByLabel('Zitattext').fill(`Quote ${n} ${w}`);
      await page.getByLabel('Autor').fill(`Author ${n} ${w}`);
      await page.getByLabel('Tags').fill(`tag-${n}-${w}`);
      await page.getByRole('button', { name: 'Speichern' }).click();
      await expect(toast(page)).toContainText('Gespeichert.');
      await heading(page, 'Zitate verwalten');
    }
    await page.goto(`/admin/quotes?q=${w}`);
    await expect(page.locator('tbody tr')).toHaveCount(2);
    for (const n of ['one', 'two']) {
      await expect(row(page, `Quote ${n} ${w}`)).toContainText(`Author ${n} ${w}`);
      await expect(row(page, `Quote ${n} ${w}`).locator('.tag')).toHaveText([`tag-${n}-${w}`]);
    }
  });

  /** The admin search, from wherever the last action left the admin. */
  async function searchFor(page: Page, q: string): Promise<void> {
    await main(page).getByRole('searchbox').fill(q);
    await main(page).getByRole('button', { name: 'Suchen' }).click();
    await expect(page).toHaveURL(new RegExp(`q=${q}`));
  }

  test('two edits in a row: the second form shows the first edit', async ({ page }) => {
    const w = uid();
    const [id] = await addQuotes([{ text: `Edit 0 ${w}`, author: `Writer 0 ${w}` }]);
    await page.goto('/admin/quotes');
    await searchFor(page, w);
    for (const n of [1, 2]) {
      await row(page, w).getByRole('link', { name: 'Bearbeiten' }).click();
      await heading(page, `Zitat bearbeiten #${id}`);
      await expect(page.getByLabel('Zitattext')).toHaveValue(`Edit ${n - 1} ${w}`);
      await expect(page.getByLabel('Autor')).toHaveValue(`Writer ${n - 1} ${w}`);
      await page.getByLabel('Zitattext').fill(`Edit ${n} ${w}`);
      await page.getByLabel('Autor').fill(`Writer ${n} ${w}`);
      await page.getByRole('button', { name: 'Speichern' }).click();
      await expect(toast(page)).toContainText('Gespeichert.');
      await expect(main(page).getByRole('searchbox')).toHaveValue(w); // back on the search it came from
      await expect(row(page, w)).toContainText(`Edit ${n} ${w}`); // which shows the edit
    }
    await page.goto(`/quote/${id}`);
    await expect(page.locator('.quote-text')).toHaveText(`Edit 2 ${w}`);
    await expect(page.locator('.quote-author')).toHaveText(`Writer 2 ${w}`);
  });

  test('"Abbrechen" twice: the editor shows the stored quote again, not the abandoned typing', async ({ page }) => {
    const w = uid();
    const [id] = await addQuotes([{ text: `Stored ${w}` }]);
    await page.goto('/admin/quotes');
    for (const _ of [1, 2]) {
      await searchFor(page, w);
      await row(page, w).getByRole('link', { name: 'Bearbeiten' }).click();
      await expect(page.getByLabel('Zitattext')).toHaveValue(`Stored ${w}`);
      await page.getByLabel('Zitattext').fill(`Abandoned ${w}`);
      await page.getByRole('link', { name: 'Abbrechen' }).click();
      await heading(page, 'Zitate verwalten');
    }
    await page.goto(`/quote/${id}`);
    await expect(page.locator('.quote-text')).toHaveText(`Stored ${w}`);
  });

  // Owner decision D2 (2026-11-22): the list comes back as the admin left it (search, page).
  test('two deletes from one search', async ({ page }) => {
    const w = uid();
    await addQuotes([{ text: `Doomed one ${w}` }, { text: `Doomed two ${w}` }]);
    await page.goto(`/admin/quotes?q=${w}`);
    page.on('dialog', (d) => d.accept());
    for (const n of [2, 1]) {
      await row(page, `Doomed ${n === 1 ? 'one' : 'two'} ${w}`)
        .getByRole('button', { name: 'Löschen' })
        .click();
      await expect(toast(page)).toContainText('Zitat gelöscht.');
      await expect(page.locator('tbody tr')).toHaveCount(n - 1);
      await expect(main(page).getByRole('searchbox')).toHaveValue(w);
    }
  });

  test('two bulk actions on one search: the ticks are gone after the first, the search kept', async ({ page }) => {
    const w = uid();
    await addQuotes([{ text: `Batch one ${w}` }, { text: `Batch two ${w}` }]);
    await page.goto(`/admin/quotes?q=${w}`);
    for (const [n, name] of [
      ['1', 'one'],
      ['2', 'two'],
    ]) {
      await expect(page.locator('tbody').getByRole('checkbox', { checked: true })).toHaveCount(0);
      await expect(page.getByLabel('Tag für die Auswahl')).toHaveValue('');
      await row(page, `Batch ${name} ${w}`).getByRole('checkbox').check();
      await page.getByLabel('Tag für die Auswahl').fill(`round-${n}-${w}`);
      await page.getByRole('button', { name: 'Anwenden' }).click();
      await expect(toast(page)).toContainText('Geänderte Zitate: 1');
      await expect(row(page, `Batch ${name} ${w}`).locator('.tag')).toHaveText([`round-${n}-${w}`]);
      await expect(main(page).getByRole('searchbox')).toHaveValue(w);
    }
    await expect(row(page, `Batch one ${w}`).locator('.tag')).toHaveText([`round-1-${w}`]); // the second round left the first alone
  });

  test('two tags in a row: the field is empty again after the first, the filter kept', async ({ page }) => {
    const w = uid();
    await page.goto(`/admin/tags?q=${w}`);
    const names = page.locator('tbody tr td:nth-child(2)');
    await expect(names).toHaveCount(0);
    for (const added of [[`tag-one-${w}`], [`tag-one-${w}`, `tag-two-${w}`]]) {
      await page.getByLabel('Tag-Name').fill(added.at(-1)!);
      await page.getByRole('button', { name: 'Tag hinzufügen' }).click();
      await expect(toast(page)).toContainText('Gespeichert.');
      await expect(page.getByLabel('Tag-Name')).toHaveValue(''); // the page again, empty field
      await expect(names).toHaveText(added); // the filtered list again (D2)
    }
  });

  // Owner decision D2 (2026-11-22): the list keeps the admin's filter.
  test('two tag deletes from one filter', async ({ page }) => {
    const w = uid();
    await addQuotes([{ text: `Tagged ${w}`, tags: `del-one-${w}, del-two-${w}` }]);
    await page.goto(`/admin/tags?q=${w}`);
    page.on('dialog', (d) => d.accept());
    for (const [n, left] of [
      ['one', 1],
      ['two', 0],
    ] as const) {
      await row(page, `del-${n}-${w}`).getByRole('button', { name: 'Löschen' }).click();
      await expect(toast(page)).toContainText('Tag gelöscht.');
      await expect(page.locator('tbody tr')).toHaveCount(left);
      await expect(page.getByPlaceholder('Tags suchen...')).toHaveValue(w);
    }
  });

  test('a tag renamed twice: the second form shows the first new name', async ({ page }) => {
    const w = uid();
    await addQuotes([{ text: `Twice renamed ${w}`, tags: `name-0-${w}` }]);
    await page.goto(`/admin/tags?q=${w}`);
    for (const n of [1, 2]) {
      await row(page, `name-${n - 1}-${w}`)
        .getByRole('link', { name: 'Bearbeiten' })
        .click();
      await heading(page, `Tag bearbeiten: name-${n - 1}-${w}`);
      await expect(page.getByLabel('Tag-Name')).toHaveValue(`name-${n - 1}-${w}`);
      await page.getByLabel('Tag-Name').fill(`name-${n}-${w}`);
      await page.getByRole('button', { name: 'Umbenennen' }).click();
      await expect(toast(page)).toContainText('Gespeichert.');
      await expect(page.locator('tbody tr td:nth-child(2)')).toHaveText([`name-${n}-${w}`]);
    }
  });

  test('two CSV files in a row: the form is empty again, and each file is imported once', async ({ page }) => {
    const w = uid();
    await page.goto('/admin/import');
    for (const n of ['one', 'two']) {
      await expect(page.getByLabel('CSV-Datei')).toHaveValue('');
      await expect(page.getByLabel('Quelle')).toHaveValue('');
      await page
        .getByLabel('CSV-Datei')
        .setInputFiles({
          name: `${n}.csv`,
          mimeType: 'text/csv',
          buffer: Buffer.from(`quote,author,category\nFile ${n} ${w},,\n`),
        });
      await page.getByLabel('Quelle').fill(`Source ${n} ${w}`);
      await page.getByRole('button', { name: 'Importieren' }).click();
      await expect(page.getByLabel('Quelle')).toHaveValue(''); // this import went through (the message is the same both times)
      await expect(toast(page)).toContainText('Zitate importiert: 1');
    }
    await page.goto(`/admin/quotes?q=${w}`);
    await expect(page.locator('tbody tr')).toHaveCount(2);
  });
});
