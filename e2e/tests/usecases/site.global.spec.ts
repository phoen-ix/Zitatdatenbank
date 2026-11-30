import type { Page } from '@playwright/test';

import {
  THE_ADMIN,
  asApiClient,
  cards,
  css,
  expect,
  given,
  operator,
  saveTheme,
  searchSite,
  test,
  themesTab,
  toast,
  total,
  uid,
} from './lib';

/* Site-wide hand-overs (COVERAGE.c.md, U6-U10, U16): settings, themes and backups
 * the admin saves in the UI and quotes the operator imports, read on a visitor's screen. Project `global`
 * (alone, after `main`); every test puts the site back as it found it. */

test.describe.configure({ mode: 'serial' });

const navbar = (page: Page) => css(page, '.navbar', 'background-color');

async function saveGeneral(admin: Page, siteName: string, perPage: string): Promise<void> {
  await admin.goto('/admin/settings');
  await admin.getByLabel('Seitenname').fill(siteName);
  await admin.getByLabel('Zitate pro Seite').fill(perPage);
  await admin.getByRole('button', { name: 'Speichern' }).click();
  await expect(toast(admin)).toContainText('Einstellungen gespeichert.');
}

async function pickTheme(admin: Page, theme: string): Promise<void> {
  await themesTab(admin);
  await admin.getByLabel(theme).check();
  await saveTheme(admin);
}

test('U6 the site name and quotes per page the admin saves are what a visitor gets; emptied, the name falls back', async ({
  browserOf,
}) => {
  const visitor = await browserOf();
  await visitor.goto('/browse');
  await expect(visitor.locator('.navbar-brand')).toContainText('Zitatdatenbank');
  await expect(cards(visitor)).toHaveCount(20);

  const admin = await browserOf(THE_ADMIN);
  await saveGeneral(admin, 'Sprüche-Archiv', '5');
  await visitor.reload();
  await expect(visitor.locator('.navbar-brand')).toContainText('Sprüche-Archiv');
  await expect(visitor).toHaveTitle('Zitate durchsuchen - Sprüche-Archiv');
  await expect(cards(visitor)).toHaveCount(5);

  await saveGeneral(admin, '', '20');
  await visitor.reload();
  await expect(visitor.locator('.navbar-brand')).toContainText('Zitatdatenbank');
  await expect(visitor).toHaveTitle('Zitate durchsuchen - Zitatdatenbank');
  await expect(cards(visitor)).toHaveCount(20);
});

test('U7 a theme the admin saves is what a visitor sees: a static one, an animated one, and back', async ({
  browserOf,
}) => {
  const visitor = await browserOf();
  await visitor.goto('/browse');
  const classic = await css(visitor, 'body', 'background-color');
  const admin = await browserOf(THE_ADMIN);

  await pickTheme(admin, 'Dunkel');
  await visitor.reload();
  expect(await css(visitor, 'body', 'background-color')).toBe('rgb(24, 24, 37)');
  await expect(visitor.locator('meta[name=theme-color]')).toHaveAttribute('content', '#1e1e2e');

  await pickTheme(admin, 'Hacker');
  await visitor.reload();
  await expect(visitor.locator('body')).toHaveClass('theme-hacker');
  await expect(visitor.locator('.typing-cursor').first()).toBeAttached(); // the quotes type themselves

  await pickTheme(admin, 'Klassisch');
  await visitor.reload();
  await expect(visitor.locator('body')).not.toHaveClass(/theme-/);
  await expect(visitor.locator('.typing-cursor')).toHaveCount(0);
  expect(await css(visitor, 'body', 'background-color')).toBe(classic);
});

test('U8 a colour, an effect and "Eigene Farben" the admin saves are what a visitor sees; "Zurücksetzen" takes the colour back', async ({
  browserOf,
}) => {
  const visitor = await browserOf();
  const admin = await browserOf(THE_ADMIN);
  await themesTab(admin);
  await expect(admin.getByLabel('Klassisch')).toBeChecked();
  await admin.locator('.color-hex[data-for=color_navbar]').fill('#123456');
  await saveTheme(admin);
  await visitor.goto('/');
  expect(await navbar(visitor)).toBe('rgb(18, 52, 86)');

  await themesTab(admin);
  await admin.getByRole('button', { name: 'Zurücksetzen' }).click();
  await expect(toast(admin)).toContainText('Einstellungen gespeichert.');
  await visitor.reload();
  expect(await navbar(visitor)).toBe('rgb(107, 76, 59)');

  await pickTheme(admin, 'Kosmos'); // switching themes saves no effects
  await themesTab(admin);
  await admin.getByLabel('Partikelanzahl').fill('7');
  await saveTheme(admin);
  await visitor.reload();
  await expect(visitor.locator('.stars-container .star')).toHaveCount(7);

  await themesTab(admin);
  await admin.getByLabel('Eigene Farben').check();
  await admin.locator('.color-hex[data-for=color_navbar]').fill('#0a7d3c');
  await saveTheme(admin);
  await visitor.reload();
  expect(await navbar(visitor)).toBe('rgb(10, 125, 60)');
  await expect(visitor.locator('.stars-container .star')).toHaveCount(0);

  await pickTheme(admin, 'Klassisch');
  await visitor.reload();
  expect(await navbar(visitor)).toBe('rgb(107, 76, 59)');
});

test("U16 quotes the operator imports on the command line are counted on a visitor's home page within a second, and found", async ({
  browserOf,
}) => {
  const w = uid();
  const visitor = await browserOf();
  await visitor.goto('/');
  const before = { quotes: await total(visitor, 'Zitate gesamt'), tags: await total(visitor, 'Tags') };

  operator.importCsv(
    `quote,author,category\nBy the operator one ${w},Operator ${w},cli-${w}\nBy the operator two ${w},Operator ${w},cli-${w}\n`,
  );

  // The site hears of it within a second: a reload in that second may still show the count from before.
  await expect(async () => {
    await visitor.reload();
    expect(await total(visitor, 'Zitate gesamt')).toBe(before.quotes + 2);
  }).toPass({ timeout: 5_000 });
  expect(await total(visitor, 'Tags')).toBe(before.tags + 1);
  await searchSite(visitor, w);
  await expect(visitor.locator('.main-content .quote-text')).toHaveText(
    [`By the operator one ${w}`, `By the operator two ${w}`],
    { ignoreCase: false },
  );
  await visitor
    .getByRole('region', { name: 'Passende Autoren' })
    .getByRole('link', { name: new RegExp(`^Operator ${w}`) })
    .click();
  await expect(visitor.getByRole('heading', { name: `Autor: Operator ${w}` })).toBeVisible();
  await expect(cards(visitor)).toHaveCount(2);
});

test.describe('backup', () => {
  const backupRow = (admin: Page, name: string) =>
    admin.locator('tbody tr').filter({ has: admin.getByText(name, { exact: true }) });

  async function createBackup(admin: Page): Promise<string> {
    await admin.goto('/admin/backup');
    const names = () => admin.locator('tbody code').allInnerTexts();
    const before = await names();
    await admin.getByRole('button', { name: 'Backup erstellen' }).click();
    await expect(toast(admin)).toContainText('Backup erstellt.');
    const made = (await names()).filter((n) => !before.includes(n));
    expect(made).toHaveLength(1);
    return made[0]!.trim();
  }

  async function restore(admin: Page, name: string): Promise<void> {
    await admin.goto('/admin/backup');
    admin.once('dialog', (d) => d.accept());
    await backupRow(admin, name).getByRole('button', { name: 'Backup wiederherstellen' }).click();
    await expect(toast(admin)).toContainText('Backup wiederhergestellt.');
  }

  async function deleteBackup(admin: Page, name: string): Promise<void> {
    admin.once('dialog', (d) => d.accept());
    await backupRow(admin, name).getByRole('button', { name: 'Backup löschen' }).click();
    await expect(toast(admin)).toContainText('Backup gelöscht.');
    await expect(backupRow(admin, name)).toHaveCount(0);
  }

  async function totalQuotes(visitor: Page): Promise<number> {
    await visitor.goto('/');
    return total(visitor, 'Zitate gesamt');
  }

  test('U9 a restore takes the site back for every visitor; restoring the newer backup brings it forward again', async ({
    browserOf,
  }) => {
    const w = uid();
    const [kept] = await given.quotes([{ text: `Kept ${w}` }]);
    const admin = await browserOf(THE_ADMIN);
    const older = await createBackup(admin);
    const [later] = await given.quotes([{ text: `Later ${w}` }]);
    const newer = await createBackup(admin);
    const visitor = await browserOf();
    const total = await totalQuotes(visitor);
    await visitor.goto(`/quote/${later}`);
    await expect(visitor.locator('.quote-text')).toHaveText(`Later ${w}`);

    await restore(admin, older);
    expect((await visitor.reload())!.status()).toBe(404);
    expect((await asApiClient(`/api/v1/quotes/${later}`)).status).toBe(404);
    await visitor.goto(`/quote/${kept}`);
    await expect(visitor.locator('.quote-text')).toHaveText(`Kept ${w}`);
    expect(await totalQuotes(visitor)).toBe(total - 1);

    await restore(admin, newer);
    await visitor.goto(`/quote/${later}`);
    await expect(visitor.locator('.quote-text')).toHaveText(`Later ${w}`);
    expect((await asApiClient(`/api/v1/quotes/${later}`)).status).toBe(200);
    expect(await totalQuotes(visitor)).toBe(total);

    for (const name of [older, newer]) await deleteBackup(admin, name);
  });

  test('U10 a backup the admin downloaded, put back by the operator once the server copy is gone, restores', async ({
    browserOf,
  }) => {
    const w = uid();
    const admin = await browserOf(THE_ADMIN);
    const name = await createBackup(admin);
    const [dl] = await Promise.all([
      admin.waitForEvent('download'),
      backupRow(admin, name).getByRole('link', { name: 'Herunterladen' }).click(),
    ]);
    expect(dl.suggestedFilename()).toBe(name);
    const [later] = await given.quotes([{ text: `Later ${w}` }]);
    const visitor = await browserOf();
    await visitor.goto(`/quote/${later}`);
    await expect(visitor.locator('.quote-text')).toHaveText(`Later ${w}`);
    await deleteBackup(admin, name); // the server's copy is gone

    operator.putBackup(await dl.path(), dl.suggestedFilename());
    await restore(admin, name);
    expect((await visitor.reload())!.status()).toBe(404);
    await deleteBackup(admin, name);
  });
});
