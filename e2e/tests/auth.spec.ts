import { addQuotes, ADMIN_PASSWORD, createAdmin, expect, heading, login, newAdmin, test, toast, uid } from './support'

/* Sign-in, sign-out and what a guest may not do. Only failed sign-ins count
 * against the limit (10 a minute per address and account, limits.spec.ts).
 * A test that signs out signs in as an admin of its own (newAdmin): a
 * sign-out ends every session of that admin. */

test('the admin signs in from the navbar and out again', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Anmelden' })).toHaveAttribute('href', '/login')
  await login(page, '/login', newAdmin())
  await heading(page, 'Admin-Dashboard')
  await expect(page.getByRole('link', { name: 'Verwaltung' })).toBeVisible()
  await page.getByRole('button', { name: 'Abmelden' }).click()
  await expect(page.getByText('Zufallszitat')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Anmelden' })).toBeVisible()
  const res = await page.request.get('/admin/', { maxRedirects: 0 })
  expect(res.status()).toBe(302)
})

test('a wrong password or an unknown user is refused with one message', async ({ page }) => {
  for (const [user, password] of [['admin', 'wrong-password'], [`nobody-${uid()}`, ADMIN_PASSWORD]]) {
    await page.goto('/login')
    await page.getByLabel('Benutzername').fill(user)
    await page.getByLabel('Passwort').fill(password)
    await page.getByRole('button', { name: 'Anmelden' }).click()
    await expect(toast(page)).toContainText('Ungültiger Benutzername oder Passwort.')
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByRole('link', { name: 'Verwaltung' })).toBeHidden()
  }
})

test('a guest sent to the login page lands on the page they asked for', async ({ page }) => {
  await login(page, '/admin/tags?q=humor')
  await heading(page, 'Tags verwalten')
  await expect(page).toHaveURL(/\/admin\/tags\?q=humor$/)
})

test('a guest who opens an admin page is asked to sign in', async ({ page }) => {
  await page.goto('/admin/settings')
  await expect(page).toHaveURL(/\/login\?next=/)
  await expect(toast(page)).toContainText('Bitte melden Sie sich an.')
  await expect(page.getByLabel('Benutzername')).toBeFocused()
})

test('a guest cannot change anything by posting to an admin action', async ({ page, adminPage }) => {
  const w = uid()
  const [id] = await addQuotes(adminPage, [{ text: `Guarded ${w}` }])
  await page.goto('/')
  const status = await page.evaluate(async (id) => {
    const token = document.querySelector<HTMLMetaElement>('meta[name=csrf-token]')!.content
    const res = await fetch(`/admin/quotes/${id}/delete`, { method: 'POST', body: new URLSearchParams({ csrf_token: token }), redirect: 'manual' })
    return res.type
  }, id)
  expect(status).toBe('opaqueredirect') // to the login page
  await page.goto(`/quote/${id}`)
  await expect(page.locator('.quote-text')).toHaveText(`Guarded ${w}`)
})

test('signed out in another tab, "Löschen" asks to sign in first, then the admin is back and nothing is deleted', async ({ page }) => {
  const w = uid()
  const user = newAdmin()
  await login(page, '/login', user)
  await heading(page, 'Admin-Dashboard')
  const [id] = await addQuotes(page, [{ text: `Kept ${w}` }])
  await page.goto(`/admin/quotes?q=${w}`)
  const other = await page.context().newPage()
  await other.goto('/admin/')
  await other.getByRole('button', { name: 'Abmelden' }).click()
  await expect(other.getByRole('link', { name: 'Anmelden' })).toBeVisible()

  page.once('dialog', (d) => d.accept())
  await page.locator('tbody tr', { hasText: w }).getByRole('button', { name: 'Löschen' }).click()
  await expect(toast(page)).toContainText('Bitte melden Sie sich an.')
  await page.getByLabel('Benutzername').fill(user)
  await page.getByLabel('Passwort').fill(ADMIN_PASSWORD)
  await page.getByRole('button', { name: 'Anmelden' }).click()
  await heading(page, 'Admin-Dashboard') // was a 405: `next` pointed at the delete action
  await page.goto(`/quote/${id}`)
  await expect(page.locator('.quote-text')).toHaveText(`Kept ${w}`)
})

// Owner decision X2 (2026-11-22): the session is a signed cookie; signing out ended only the browser's own copy.
test('a copy of the session taken before signing out is refused afterwards', async ({ page, browser, baseURL }) => {
  await login(page, '/login', newAdmin())
  await heading(page, 'Admin-Dashboard')
  const copied = await browser.newContext({ baseURL, storageState: await page.context().storageState() })
  const copy = await copied.newPage()
  await copy.goto('/admin/quotes')
  await heading(copy, 'Zitate verwalten')
  await page.goto('/admin/tags') // the original keeps working beside the copy
  await heading(page, 'Tags verwalten')
  await page.getByRole('button', { name: 'Abmelden' }).click()
  await expect(page.getByRole('link', { name: 'Anmelden' })).toBeVisible()
  await copy.goto('/admin/quotes')
  await expect(toast(copy)).toContainText('Bitte melden Sie sich an.')
  await expect(copy.getByRole('link', { name: 'Verwaltung' })).toBeHidden()
  await copied.close()
})

test('a new password from `flask create-admin` ends the sessions signed in with the old one', async ({ page }) => {
  const user = newAdmin()
  const password = `new-${uid()}`
  await login(page, '/login', user)
  await heading(page, 'Admin-Dashboard')
  createAdmin(user, password)
  await page.goto('/admin/quotes')
  await expect(toast(page)).toContainText('Bitte melden Sie sich an.')
  await login(page, page.url(), user) // the old password
  await expect(toast(page)).toContainText('Ungültiger Benutzername oder Passwort.')
  await login(page, page.url(), user, password)
  await heading(page, 'Zitate verwalten') // signed in, on the page it asked for
})

test('a form posted with an expired CSRF token comes back with what was typed; sent again, it is saved', async ({ adminPage: page }) => {
  const w = uid()
  await page.goto('/admin/quotes/add')
  // the quote form's token; the nav's logout form carries its own
  await page.locator('form', { has: page.getByLabel('Zitattext') }).locator('input[name=csrf_token]').evaluate((el: HTMLInputElement) => (el.value = 'expired'))
  await page.getByLabel('Zitattext').fill(`Expired ${w}`)
  await page.getByLabel('Autor').fill(`Typed ${w}`)
  await page.getByRole('button', { name: 'Speichern' }).click()
  await expect(toast(page)).toContainText('Das Formular war abgelaufen. Bitte noch einmal absenden.')
  await heading(page, 'Zitat hinzufügen')
  await expect(page.getByLabel('Zitattext')).toHaveValue(`Expired ${w}`)
  await expect(page.getByLabel('Autor')).toHaveValue(`Typed ${w}`)
  const list = await page.context().newPage()
  await list.goto(`/admin/quotes?q=${w}`)
  await expect(list.locator('tbody tr')).toHaveCount(0) // nothing saved yet

  await page.getByRole('button', { name: 'Speichern' }).click()
  await expect(toast(page)).toContainText('Gespeichert.')
  await list.reload()
  await expect(list.locator('tbody tr')).toContainText([`Typed ${w}`])
})
