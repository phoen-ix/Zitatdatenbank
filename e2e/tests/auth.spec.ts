import {
  addQuotes,
  ADMIN_PASSWORD,
  createAdmin,
  expect,
  heading,
  login,
  newAdmin,
  row,
  test,
  toast,
  uid,
} from './support';

/* Sign-in, sign-out and what a guest may not do. Only failed sign-ins count
 * against the limit (10 a minute per address and account, limits.spec.ts).
 * A test that signs out signs in as an admin of its own (newAdmin): a
 * sign-out ends every session of that admin. */

test('the admin signs in from the navbar and out again', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Anmelden' })).toHaveAttribute('href', '/login');
  await login(page, '/login', newAdmin());
  await heading(page, 'Admin-Dashboard');
  await expect(page.getByRole('link', { name: 'Verwaltung' })).toBeVisible();
  await page.getByRole('button', { name: 'Abmelden' }).click();
  await expect(page.getByRole('link', { name: 'Anmelden' })).toBeVisible();
  await expect(page).toHaveURL(/:\d+\/$/); // the home page
  const res = await page.request.get('/admin', { maxRedirects: 0 });
  expect(res.status()).toBe(303);
  expect(res.headers().location).toBe('/login?next=%2Fadmin');
});

test('a wrong password or an unknown user is refused with one message', async ({ page }) => {
  for (const [user, password] of [
    ['admin', 'wrong-password'],
    [`nobody-${uid()}`, ADMIN_PASSWORD],
  ] as const) {
    await page.goto('/login');
    await page.getByLabel('Benutzername').fill(user);
    await page.getByLabel('Passwort').fill(password);
    await page.getByRole('button', { name: 'Anmelden' }).click();
    await expect(toast(page)).toContainText('Ungültiger Benutzername oder Passwort.');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByLabel('Benutzername')).toHaveValue(user); // the name stays, the password does not
    await expect(page.getByLabel('Passwort')).toHaveValue('');
    await expect(page.getByRole('link', { name: 'Verwaltung' })).toBeHidden();
  }
});

test('a guest sent to the login page lands on the page they asked for', async ({ page }) => {
  await login(page, '/admin/tags?q=humor');
  await heading(page, 'Tags verwalten');
  await expect(page).toHaveURL(/\/admin\/tags\?q=humor$/);
});

test('a guest who opens an admin page is asked to sign in', async ({ page }) => {
  await page.goto('/admin/settings');
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fsettings$/);
  await expect(toast(page)).toContainText('Bitte melden Sie sich an.');
  await expect(page.getByLabel('Benutzername')).toBeFocused();
});

test('a guest cannot change anything by posting to an admin action', async ({ page, baseURL }) => {
  const w = uid();
  const [id] = await addQuotes([{ text: `Guarded ${w}` }]);
  const res = await page.request.post('/admin/quotes?/delete', {
    form: { id: String(id) },
    headers: { origin: new URL(baseURL!).origin, accept: 'text/html' }, // as the site's own form sends it
    maxRedirects: 0,
  });
  expect(res.status()).toBe(303);
  expect(res.headers().location).toBe('/login?next=%2Fadmin%2Fquotes');
  await page.goto(`/quote/${id}`);
  await expect(page.locator('.quote-text')).toHaveText(`Guarded ${w}`);
});

test('signed out in another tab, "Löschen" asks to sign in first, then the admin is back and nothing is deleted', async ({
  page,
}) => {
  const w = uid();
  const user = newAdmin();
  await login(page, '/login', user);
  await heading(page, 'Admin-Dashboard');
  const [id] = await addQuotes([{ text: `Kept ${w}` }]);
  await page.goto(`/admin/quotes?q=${w}`);
  const other = await page.context().newPage();
  await other.goto('/admin');
  await other.getByRole('button', { name: 'Abmelden' }).click();
  await expect(other.getByRole('link', { name: 'Anmelden' })).toBeVisible();

  page.once('dialog', (d) => d.accept());
  await row(page, w).getByRole('button', { name: 'Löschen' }).click();
  await expect(toast(page)).toContainText('Bitte melden Sie sich an.');
  await page.getByLabel('Benutzername').fill(user);
  await page.getByLabel('Passwort').fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await heading(page, 'Zitate verwalten'); // the list the form was on, never the delete action itself
  await page.goto(`/quote/${id}`);
  await expect(page.locator('.quote-text')).toHaveText(`Kept ${w}`);
});

// Owner decision X2 (2026-11-22): signing out ends every session of the account, not only the browser's own.
test('a copy of the session taken before signing out is refused afterwards', async ({
  page,
  browser,
  baseURL,
  problems,
}) => {
  await login(page, '/login', newAdmin());
  await heading(page, 'Admin-Dashboard');
  const copied = await browser.newContext({ baseURL, storageState: await page.context().storageState() });
  const copy = await copied.newPage();
  await copy.goto('/admin/quotes');
  await heading(copy, 'Zitate verwalten');
  await page.goto('/admin/tags'); // the original keeps working beside the copy
  await heading(page, 'Tags verwalten');
  await page.getByRole('button', { name: 'Abmelden' }).click();
  await expect(page.getByRole('link', { name: 'Anmelden' })).toBeVisible();
  await copy.goto('/admin/quotes');
  await expect(toast(copy)).toContainText('Bitte melden Sie sich an.');
  await expect(copy.getByRole('link', { name: 'Verwaltung' })).toBeHidden();
  await copied.close();
  expect(problems).toEqual([]);
});

test('a new password from `create-admin` ends the sessions signed in with the old one', async ({ page }) => {
  const user = newAdmin();
  const password = `new-${uid()}`;
  await login(page, '/login', user);
  await heading(page, 'Admin-Dashboard');
  createAdmin(user, password);
  await page.goto('/admin/quotes');
  await expect(toast(page)).toContainText('Bitte melden Sie sich an.');
  await login(page, page.url(), user); // the old password
  await expect(toast(page)).toContainText('Ungültiger Benutzername oder Passwort.');
  await login(page, page.url(), user, password);
  await heading(page, 'Zitate verwalten'); // signed in, on the page it asked for
});

test('a form sent from another site is refused and changes nothing; the same form from this site is saved', async ({
  adminPage: page,
  baseURL,
}) => {
  const w = uid();
  const send = (origin: string) =>
    page.request.post('/admin/quotes/add', {
      form: { text: `Posted ${w}`, author: origin, language: 'de' },
      headers: { origin, accept: 'text/html' },
      maxRedirects: 0,
    });
  expect((await send('https://elsewhere.example')).status()).toBe(403);
  await page.goto(`/admin/quotes?q=${w}`);
  await expect(page.locator('tbody tr')).toHaveCount(0);

  const own = new URL(baseURL!).origin;
  expect((await send(own)).status()).toBe(303);
  await page.reload();
  await expect(page.locator('tbody tr')).toContainText([own]);
});
