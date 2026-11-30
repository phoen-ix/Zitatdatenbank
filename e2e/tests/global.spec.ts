import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import {
  addQuotes,
  ADMIN_STATE,
  cards,
  css,
  DB_CONTAINER,
  expect,
  heading,
  inApi,
  postsOf,
  saveTheme,
  searchAnswered,
  test,
  themesTab,
  toast,
  uid,
} from './support';
import type { Page } from '@playwright/test';

/* Site-wide state: settings, themes, backup and restore. Runs after `main`,
 * alone (project `global`), and puts every setting back. */

test.use({ storageState: ADMIN_STATE });
test.describe.configure({ mode: 'serial' });

async function saveGeneral(page: Page, siteName: string, perPage: string): Promise<void> {
  await page.goto('/admin/settings');
  await page.getByLabel('Seitenname').fill(siteName);
  await page.getByLabel('Zitate pro Seite').fill(perPage);
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(toast(page)).toContainText('Einstellungen gespeichert.');
}

test('site name and quotes per page apply to every visitor; an empty name falls back', async ({
  page,
  browser,
  baseURL,
}) => {
  const w = uid();
  await addQuotes(Array.from({ length: 6 }, (_, i) => ({ text: `Per page ${i} ${w}` })));
  await saveGeneral(page, 'Sprüche-Archiv', '5');
  await expect(page.locator('.navbar-brand')).toContainText('Sprüche-Archiv'); // the admin's own page, at once
  const guest = await (await browser.newContext({ baseURL })).newPage();
  await guest.goto('/browse');
  await expect(guest.locator('.navbar-brand')).toContainText('Sprüche-Archiv');
  await expect(guest).toHaveTitle('Zitate durchsuchen - Sprüche-Archiv');
  await expect(cards(guest)).toHaveCount(5);
  await guest.goto(`/search?q=${w}`);
  await searchAnswered(guest);
  await expect(cards(guest)).toHaveCount(5); // of 6 hits

  await saveGeneral(page, '', '20');
  await expect(page.getByLabel('Seitenname')).toHaveValue('Zitatdatenbank');
  await guest.goto('/browse');
  await expect(guest.locator('.navbar-brand')).toContainText('Zitatdatenbank');
  await expect(cards(guest)).toHaveCount(20);
  await guest.context().close();
});

test('quotes per page outside 5-100 is blocked by the form', async ({ page }) => {
  await page.goto('/admin/settings');
  await page.getByLabel('Zitate pro Seite').fill('500');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByLabel('Zitate pro Seite')).toHaveJSProperty('validity.rangeOverflow', true);
  await expect(page.locator('#toastContainer .toast')).toHaveCount(0);
});

test('the settings tabs switch between "Allgemein" and "Themen"', async ({ page }) => {
  await themesTab(page);
  await expect(page.getByLabel('Seitenname')).toBeHidden();
  await page.getByRole('link', { name: 'Allgemein', exact: true }).click();
  await expect(page.getByLabel('Seitenname')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Thema auswählen' })).toBeHidden();
  await page.getByRole('link', { name: 'Themen', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Thema auswählen' })).toBeVisible();
});

test('a static theme recolours the site; a dark one keeps text readable', async ({ page }) => {
  await themesTab(page);
  await expect(page.getByLabel('Klassisch')).toBeChecked();
  await page.locator('.theme-card[data-theme=dunkel] > div').first().click(); // the preview, not the radio
  await expect(page.getByLabel('Dunkel')).toBeChecked();
  await expect(page.getByLabel('Navigationsleiste')).toHaveValue('#1e1e2e');
  await expect(page.locator('#effectsSection')).toBeHidden();
  expect(await css(page, 'body', 'background-color')).toBe('rgb(24, 24, 37)'); // the form previews what is chosen
  await saveTheme(page);
  await page.goto('/browse');
  expect(await css(page, 'body', 'background-color')).toBe('rgb(24, 24, 37)');
  expect(await css(page, '.main-content .quote', 'color')).toBe('rgb(205, 214, 244)');
  await expect(page.locator('meta[name=theme-color]')).toHaveAttribute('content', '#1e1e2e');
});

test('an animated theme adds its effects, which can be tuned', async ({ page }) => {
  await themesTab(page);
  await page.getByLabel('Hacker').check();
  await expect(page.locator('#effectsSection')).toBeVisible();
  await saveTheme(page); // switching themes saves no colours or effects
  await page.goto('/browse');
  await expect(page.locator('body')).toHaveClass('theme-hacker');
  await expect(page.locator('.typing-cursor').first()).toBeAttached(); // the quotes type themselves

  await themesTab(page);
  await expect(page.getByLabel('Tippgeschwindigkeit')).not.toHaveValue('0');
  await page.getByLabel('Tippgeschwindigkeit').fill('0');
  await saveTheme(page);
  await page.goto('/browse');
  await expect(page.locator('.quote-text').first()).toBeVisible();
  await expect(page.locator('.typing-cursor')).toHaveCount(0);
  await themesTab(page);
  await expect(page.getByLabel('Tippgeschwindigkeit')).toHaveValue('0');

  await page.getByLabel('Kosmos').check();
  await saveTheme(page);
  await page.goto('/');
  await expect(page.locator('.stars-container .star')).toHaveCount(80);
  await themesTab(page);
  await page.getByLabel('Partikelanzahl').fill('7');
  await saveTheme(page);
  await page.goto('/');
  await expect(page.locator('.stars-container .star')).toHaveCount(7);
});

test('customising the current theme overrides a colour; "Zurücksetzen" restores it', async ({ page }) => {
  await themesTab(page);
  await page.getByLabel('Klassisch').check();
  await saveTheme(page); // switching themes saves no colours
  await themesTab(page);
  await page.locator('.color-hex[data-for=color_navbar]').fill('#12345');
  await expect(page.getByLabel('Navigationsleiste')).toHaveValue('#6b4c3b'); // incomplete: ignored
  await page.locator('.color-hex[data-for=color_navbar]').fill('#123456');
  await expect(page.getByLabel('Navigationsleiste')).toHaveValue('#123456');
  await saveTheme(page);
  await page.goto('/');
  expect(await css(page, '.navbar', 'background-color')).toBe('rgb(18, 52, 86)');

  await themesTab(page);
  await expect(page.getByLabel('Navigationsleiste')).toHaveValue('#123456');
  await page.getByRole('button', { name: 'Zurücksetzen' }).click();
  await expect(toast(page)).toContainText('Einstellungen gespeichert.');
  await expect(page.getByLabel('Navigationsleiste')).toHaveValue('#6b4c3b');
  expect(await css(page, '.navbar', 'background-color')).toBe('rgb(107, 76, 59)');
});

// Owner decision D6 (2026-11-22): it reset the card only clicked on, and the saved theme kept its colour.
test('"Zurücksetzen" resets the saved theme, also while another card is only selected', async ({ page }) => {
  await themesTab(page);
  await expect(page.getByLabel('Klassisch')).toBeChecked();
  await page.locator('.color-hex[data-for=color_navbar]').fill('#123456');
  await saveTheme(page);
  await themesTab(page);
  await page.getByLabel('Wald').check();
  await page.getByRole('button', { name: 'Zurücksetzen' }).click();
  await expect(toast(page)).toContainText('Einstellungen gespeichert.');
  await expect(page.getByLabel('Klassisch')).toBeChecked();
  await expect(page.getByLabel('Navigationsleiste')).toHaveValue('#6b4c3b');
  expect(await css(page, '.navbar', 'background-color')).toBe('rgb(107, 76, 59)');
});

test('switching to another theme forgets the colours saved for the one before', async ({ page }) => {
  await themesTab(page);
  await page.getByLabel('Wald').check();
  await saveTheme(page);
  await themesTab(page);
  const wald = await page.getByLabel('Navigationsleiste').inputValue();
  await page.locator('.color-hex[data-for=color_navbar]').fill('#abcdef');
  await saveTheme(page);
  await themesTab(page);
  await expect(page.getByLabel('Navigationsleiste')).toHaveValue('#abcdef');
  await page.getByLabel('Klassisch').check();
  await saveTheme(page);
  await themesTab(page);
  await page.getByLabel('Wald').check();
  await expect(page.getByLabel('Navigationsleiste')).toHaveValue(wald); // nothing kept for a theme that is not the site's
  await saveTheme(page);
  await page.goto('/');
  expect(await css(page, '.navbar', 'background-color')).toBe('rgb(45, 106, 79)'); // Wald's own #2d6a4f
});

test('"Eigene Farben" builds a theme from the colour fields, and keeps them for the next time', async ({ page }) => {
  await themesTab(page);
  await page.getByLabel('Eigene Farben').check();
  await expect(page.locator('#effectsSection')).toBeHidden();
  await page.locator('.color-hex[data-for=color_navbar]').fill('#0a7d3c');
  await page.locator('.color-hex[data-for=color_bg]').fill('#fdfae8');
  await saveTheme(page);
  await page.goto('/');
  expect(await css(page, '.navbar', 'background-color')).toBe('rgb(10, 125, 60)');
  expect(await css(page, 'body', 'background-color')).toBe('rgb(253, 250, 232)');
  await themesTab(page);
  await expect(page.getByLabel('Eigene Farben')).toBeChecked();
  await expect(page.getByLabel('Navigationsleiste')).toHaveValue('#0a7d3c');
  await expect(page.getByRole('button', { name: 'Zurücksetzen' })).toBeHidden(); // no defaults to go back to

  await page.getByLabel('Klassisch').check();
  await saveTheme(page);
  await page.goto('/');
  expect(await css(page, '.navbar', 'background-color')).toBe('rgb(107, 76, 59)');
  await themesTab(page);
  await page.getByLabel('Eigene Farben').check(); // the admin's own colours are still there to go back to
  await expect(page.getByLabel('Navigationsleiste')).toHaveValue('#0a7d3c');
  await expect(page.getByLabel('Hintergrund', { exact: true })).toHaveValue('#fdfae8');
});

test.describe('backup', () => {
  const backupRow = (page: Page, file: string) =>
    page.locator('tbody tr', { has: page.locator('code', { hasText: file }) }); // not the log's rows
  const log = (page: Page) => page.locator('table').last();

  test('create a backup, download it, restore it (later changes are gone), delete it', async ({ page }) => {
    await page.goto('/admin/backup');
    await heading(page, 'Backup');
    await page.getByRole('button', { name: 'Backup erstellen' }).click();
    await expect(toast(page)).toContainText('Backup erstellt.');
    const file = (await page.locator('tbody code').first().innerText()).trim();
    expect(file).toMatch(/^zitate_backup_\d{4}_\d\d_\d\d_\d\d-\d\d-\d\d\.tar\.gz$/);
    const backup = backupRow(page, file);
    await expect(log(page)).toContainText(`Backup created: ${file}`);

    const download = page.waitForEvent('download');
    await backup.getByRole('link', { name: 'Herunterladen' }).click();
    const dl = await download;
    expect(dl.suggestedFilename()).toBe(file);
    expect([...readFileSync(await dl.path()).subarray(0, 2)]).toEqual([0x1f, 0x8b]); // gzip

    const w = uid();
    const [id] = await addQuotes([{ text: `After the backup ${w}` }]);
    const posted = postsOf(page);
    page.once('dialog', (d) => d.dismiss());
    await backup.getByRole('button', { name: 'Backup wiederherstellen' }).click();
    expect(posted).toEqual([]); // dismissed: the form sent nothing
    await expect(page.locator('#toastContainer .toast')).toHaveCount(0);
    expect((await page.goto(`/quote/${id}`))!.status()).toBe(200);

    await page.goto('/admin/backup');
    page.once('dialog', (d) => {
      expect(d.message()).toBe('Wirklich wiederherstellen? Alle aktuellen Daten werden überschrieben!');
      return d.accept();
    });
    await backup.getByRole('button', { name: 'Backup wiederherstellen' }).click();
    await expect(toast(page)).toContainText('Backup wiederhergestellt.');
    await expect(log(page)).toContainText(`Restored from: ${file}`);
    expect((await page.goto(`/quote/${id}`))!.status()).toBe(404);
    await page.goto('/browse');
    await expect(cards(page).first()).toBeVisible();

    await page.goto('/admin/backup');
    page.once('dialog', (d) => d.accept());
    await backup.getByRole('button', { name: 'Backup löschen' }).click();
    await expect(toast(page)).toContainText('Backup gelöscht.');
    await expect(backup).toHaveCount(0);
    await expect(log(page)).toContainText(`Deleted backup: ${file}`);
  });

  test('a backup or restore that fails says why', async ({ page, problems }) => {
    const bogus = 'zitate_backup_2001_01_01_00-00-00.tar.gz';
    inApi(['chmod', '555', '/backups']);
    try {
      await page.goto('/admin/backup');
      await page.getByRole('button', { name: 'Backup erstellen' }).click();
      await expect(toast(page)).toContainText(/^\s*Backup fehlgeschlagen: .*Permission denied/);
      // The one server error of this test: the server could not do what was asked, and the form says so.
      expect(problems.splice(0)).toEqual([expect.stringMatching(/^HTTP 500 .*\/admin\/backup\?\/create$/)]);
      await page.reload();
      await expect(log(page).locator('tr', { hasText: 'Permission denied' }).first()).toContainText('ERROR');
    } finally {
      inApi(['chmod', '755', '/backups']);
    }
    inApi(['sh', '-c', `echo not-a-tarball > /backups/${bogus}`]);
    await page.goto('/admin/backup');
    page.once('dialog', (d) => d.accept());
    await backupRow(page, bogus).getByRole('button', { name: 'Backup wiederherstellen' }).click();
    await expect(toast(page)).toContainText('Wiederherstellung fehlgeschlagen: ');
    await page.goto('/browse'); // the site is as it was
    await expect(cards(page).first()).toBeVisible();
    await page.goto('/admin/backup');
    page.once('dialog', (d) => d.accept());
    await backupRow(page, bogus).getByRole('button', { name: 'Backup löschen' }).click();
    await expect(toast(page)).toContainText('Backup gelöscht.');
  });

  test('unknown or malformed backup names are 404s; a backup already removed in another tab is said to be gone', async ({
    page,
  }) => {
    // a file that is there but not a backup: only the name check refuses it
    inApi(['sh', '-c', 'echo private > /backups/not-a-backup.tar.gz']);
    try {
      for (const name of ['zitate_backup_2000_01_01_00-00-00.tar.gz', 'not-a-backup.tar.gz', '..%2Fapp.py']) {
        expect((await page.request.get(`/admin/backup/${name}/download`)).status(), name).toBe(404);
      }
      await page.goto('/admin/backup');
      await expect(page.locator('tbody code', { hasText: 'not-a-backup' })).toHaveCount(0); // not listed either
    } finally {
      inApi(['rm', '-f', '/backups/not-a-backup.tar.gz']);
    }

    const stale = 'zitate_backup_2002_02_02_00-00-00.tar.gz';
    inApi(['sh', '-c', `echo not-a-tarball > /backups/${stale}`]);
    await page.goto('/admin/backup');
    const other = await page.context().newPage();
    await other.goto('/admin/backup');
    other.once('dialog', (d) => d.accept());
    await backupRow(other, stale).getByRole('button', { name: 'Backup löschen' }).click();
    await expect(toast(other)).toContainText('Backup gelöscht.');
    for (const button of ['Backup wiederherstellen', 'Backup löschen']) {
      page.once('dialog', (d) => d.accept());
      await backupRow(page, stale).getByRole('button', { name: button }).click(); // the first tab still lists it
      await expect(toast(page)).toContainText('Backup nicht gefunden.');
      await page.locator('.toast').getByRole('button', { name: 'Schließen' }).click();
    }
  });
});

test('with the database down, pages show the error page and /health reports it', async ({
  browser,
  baseURL,
  request,
}) => {
  const page = await (await browser.newContext({ baseURL })).newPage(); // unwatched: 5xx expected
  execFileSync('docker', ['stop', DB_CONTAINER]);
  try {
    const res = await page.goto('/browse');
    expect(res!.status()).toBe(503);
    await expect(page.getByRole('heading', { name: '503' })).toBeVisible();
    await expect(
      page.getByText('Die Seite ist gerade nicht erreichbar. Bitte später noch einmal versuchen.'),
    ).toBeVisible();
    await page.locator('.main-content').getByRole('link', { name: 'Startseite' }).click();
    await expect(page).toHaveURL(/:\d+\/$/);
    await expect(page.getByRole('heading', { name: '503' })).toBeVisible(); // still down: the same page
    const health = await request.get('/health');
    expect(health.status()).toBe(503);
    expect(await health.json()).toEqual({ status: 'error', checks: { database: 'error' } });
  } finally {
    execFileSync('docker', ['start', DB_CONTAINER]);
    await expect.poll(async () => (await request.get('/health')).status(), { timeout: 90_000 }).toBe(200);
    await page.context().close();
  }
});
