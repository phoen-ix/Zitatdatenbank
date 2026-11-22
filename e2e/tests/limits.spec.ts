import { expect, heading, login, RATE_LIMITED, test, toast, uid } from './support'

/* The rate limits, run into on purpose. Last project (`limits`): it leaves
 * /search and /api/random blocked for this address for up to a minute. */

test.describe.configure({ mode: 'serial' })

test('ten failed sign-ins for one account end on a page that says so; the admin still gets in', async ({ page }) => {
  const user = `nobody-${uid()}` // its own count: only failed sign-ins for this account from here
  await page.goto('/login')
  for (let i = 0; i < 10; i++) {
    await page.getByLabel('Benutzername').fill(user)
    await page.getByLabel('Passwort').fill('wrong-password')
    await page.getByRole('button', { name: 'Anmelden' }).click()
    await expect(page.getByLabel('Passwort')).toHaveValue('') // the form again
    await expect(toast(page)).toContainText('Ungültiger Benutzername oder Passwort.')
  }
  await page.getByLabel('Benutzername').fill(user)
  await page.getByLabel('Passwort').fill('wrong-password')
  await page.getByRole('button', { name: 'Anmelden' }).click()
  await expect(page.getByText('Zufallszitat')).toBeVisible() // a working page, not a redirect loop
  await expect(toast(page)).toContainText(RATE_LIMITED)
  await login(page)
  await heading(page, 'Admin-Dashboard')
})

test('too many searches end on a page that says so', async ({ page }) => {
  await page.goto('/search?q=life')
  await expect(async () => {
    const form = page.locator('.main-content form')
    if (!(await form.isVisible())) await page.goto('/search?q=life')
    await form.getByRole('searchbox').fill('love')
    await form.getByRole('button', { name: 'Suchen' }).click()
    await expect(toast(page)).toContainText(RATE_LIMITED, { timeout: 100 })
  }).toPass({ intervals: [100], timeout: 60_000 })
  await expect(page.getByText('Zufallszitat')).toBeVisible()
})

test('the API answers 429 with JSON once the limit is used up', async ({ request }) => {
  let res = await request.get('/api/random')
  for (let i = 0; i < 31 && res.status() === 200; i++) res = await request.get('/api/random')
  expect(res.status()).toBe(429)
  expect(await res.json()).toMatchObject({ status: 'error', detail: '30 per 1 minute' })
  expect(res.headers()['x-ratelimit-remaining']).toBe('0')
  expect(Number(res.headers()['retry-after'])).toBeGreaterThan(0)
})
