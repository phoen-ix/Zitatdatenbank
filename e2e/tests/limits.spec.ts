import { expect, heading, login, RATE_LIMITED, test, toast, uid } from './support';

/* The rate limits, run into on purpose. Last project (`limits`): it leaves
 * the search and /api/v1/quotes/random blocked for this address for up to a minute. */

test.describe.configure({ mode: 'serial' });

test('ten failed sign-ins for one account end on a page that says so; the admin still gets in', async ({ page }) => {
  const user = `nobody-${uid()}`; // its own count: only failed sign-ins for this account from here
  await page.goto('/login');
  // Ten a minute, by the clock's minutes: the eleventh is refused - or, when a new minute began on the
  // way and the count with it, the eleventh of that minute. Never an earlier one.
  let refusedAt = 0;
  for (let attempt = 1; attempt <= 22; attempt++) {
    await page.getByLabel('Benutzername').fill(user);
    await page.getByLabel('Passwort').fill('wrong-password');
    await page.getByRole('button', { name: 'Anmelden' }).click();
    await expect(page.getByLabel('Passwort')).toHaveValue(''); // the form again
    await expect(page.getByLabel('Benutzername')).toHaveValue(user); // with the name as typed
    await expect(toast(page)).toContainText(/Ungültiger Benutzername oder Passwort\.|Zu viele Anfragen/);
    if (RATE_LIMITED.test(await toast(page).innerText())) {
      refusedAt = attempt;
      break;
    }
  }
  expect(refusedAt).toBeGreaterThanOrEqual(11);
  expect(refusedAt).toBeLessThanOrEqual(21);
  await expect(page.getByLabel('Passwort')).toBeVisible(); // a working page, not a redirect loop
  await login(page);
  await heading(page, 'Admin-Dashboard');
});

test('too many searches end on a page that says so', async ({ page }) => {
  await expect(async () => {
    await page.goto('/search?q=love');
    await expect(page.getByText(RATE_LIMITED)).toBeVisible({ timeout: 100 });
  }).toPass({ intervals: [100], timeout: 60_000 });
  await heading(page, '429');
  await page.getByRole('link', { name: 'Startseite' }).last().click(); // and the rest of the site still works
  await expect(page.getByText('Zufallszitat')).toBeVisible();
});

test('the API answers 429 with JSON once the limit is used up', async ({ request }) => {
  let res = await request.get('/api/v1/quotes/random');
  // 30 a minute; twice as many tries, in case a new minute (and a new count) begins on the way
  for (let i = 0; i < 62 && res.status() === 200; i++) res = await request.get('/api/v1/quotes/random');
  expect(res.status()).toBe(429);
  expect(await res.json()).toEqual({ error: 'rate_limited' });
  expect(res.headers()['x-ratelimit-remaining']).toBe('0');
  expect(Number(res.headers()['retry-after'])).toBeGreaterThan(0);
});
