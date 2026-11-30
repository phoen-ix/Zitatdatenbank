import { ADMIN_STATE, css, expect, saveTheme, test, themesTab, toast } from './support';

/* repeat.spec.ts for what changes the whole site: project `global` (its name
 * matches), after global.spec.ts, alone. Leaves the theme and the backup
 * list as it found them. */

test.use({ storageState: ADMIN_STATE });
test.describe.configure({ mode: 'serial' });

test('a colour override, "Zurücksetzen", and the same again', async ({ page }) => {
  for (const _ of [1, 2]) {
    await themesTab(page);
    await expect(page.getByLabel('Klassisch')).toBeChecked();
    await expect(page.getByLabel('Navigationsleiste')).toHaveValue('#6b4c3b');
    await page.locator('.color-hex[data-for=color_navbar]').fill('#123456');
    await saveTheme(page);
    await page.goto('/');
    expect(await css(page, '.navbar', 'background-color')).toBe('rgb(18, 52, 86)');
    await themesTab(page);
    await expect(page.getByLabel('Navigationsleiste')).toHaveValue('#123456');
    await page.getByRole('button', { name: 'Zurücksetzen' }).click();
    await expect(toast(page)).toContainText('Einstellungen gespeichert.');
    expect(await css(page, '.navbar', 'background-color')).toBe('rgb(107, 76, 59)');
  }
});

test('two backups in a row are two files, each logged; then both are deleted', async ({ page }) => {
  await page.goto('/admin/backup');
  const files = page.locator('tbody tr', { has: page.locator('code') }); // not the log's rows
  const before = await files.count();
  for (const n of [1, 2]) {
    await page.getByRole('button', { name: 'Backup erstellen' }).click();
    await expect(files).toHaveCount(before + n);
    await expect(toast(page)).toContainText('Backup erstellt.');
  }
  const names = (await files.locator('code').allInnerTexts()).slice(0, 2).map((n) => n.trim());
  expect(new Set(names).size).toBe(2);
  for (const name of names) {
    expect(name).toMatch(/^zitate_backup_[\d_-]+\.tar\.gz$/);
    await expect(page.locator('table').last()).toContainText(`Backup created: ${name}`);
  }

  page.on('dialog', (d) => d.accept());
  for (const [i, name] of names.entries()) {
    await files.filter({ hasText: name }).getByRole('button', { name: 'Backup löschen' }).click();
    await expect(files).toHaveCount(before + 1 - i);
    await expect(toast(page)).toContainText('Backup gelöscht.');
  }
});
