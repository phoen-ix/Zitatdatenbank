import type { Page } from '@playwright/test'

import { THE_ADMIN, asApiClient, expect, given, heading, test, toast, uid } from './lib'

/* Quotes, from the admin's hand to a visitor's screen and an API client, and
 * a link from one visitor to another (COVERAGE.c.md, U1-U5). The admin signs
 * in through the form in a browser of their own; the visitor reads the quote
 * where a visitor reads it, after the admin acted. */

const main = (page: Page) => page.locator('.main-content')
const row = (page: Page, text: string) => page.locator('tbody tr', { hasText: text })
const badges = (page: Page) => page.locator('.card-body a.badge')
const cards = (page: Page) => page.locator('.main-content .card')

/** The admin finds quotes by a word in "Zitate verwalten". */
async function findInAdminList(admin: Page, word: string): Promise<void> {
  await admin.getByRole('link', { name: 'Zitate verwalten', exact: true }).first().click()
  await main(admin).getByRole('searchbox').fill(word)
  await main(admin).getByRole('button', { name: 'Suchen' }).click()
  await expect(row(admin, word)).toHaveCount(1)
}

test('U1 a quote the admin adds in the form is found by a visitor and served to an API client', async ({ browserOf }) => {
  const w = uid()
  const admin = await browserOf(THE_ADMIN)
  await admin.getByRole('link', { name: 'Zitat hinzufügen', exact: true }).first().click()
  await heading(admin, 'Zitat hinzufügen')
  await admin.getByLabel('Zitattext').fill(`Handed over ${w}`)
  await admin.getByLabel('Autor').fill(`Giver ${w}`)
  await admin.getByLabel('Tags').fill(`given-${w}, second-${w}`)
  await admin.getByRole('button', { name: 'Speichern' }).click()
  await expect(toast(admin)).toContainText('Gespeichert.')

  const visitor = await browserOf()
  await visitor.goto('/')
  await visitor.getByRole('searchbox').fill(w)
  await visitor.getByRole('searchbox').press('Enter')
  await cards(visitor).filter({ hasText: `Handed over ${w}` }).getByRole('link', { name: 'Zitatdetails' }).click()
  await expect(visitor.locator('.quote-text')).toHaveText(`Handed over ${w}`)
  await expect(visitor.locator('.quote-author')).toHaveText(`Giver ${w}`)
  await expect(badges(visitor)).toHaveText([`given-${w}`, `second-${w}`])

  const id = Number(new URL(visitor.url()).pathname.split('/').pop())
  expect(await asApiClient(`/api/quotes/${id}`)).toEqual({
    status: 200,
    json: { id, text: `Handed over ${w}`, author: `Giver ${w}`, tags: [`given-${w}`, `second-${w}`] },
  })
})

test('U2 an edit reaches the visitor who has the quote open, and the API', async ({ browser, browserOf }) => {
  const w = uid()
  const [id] = await given.quotes(browser, [{ text: `Before ${w}`, author: `Old ${w}`, tags: `keep-${w}, drop-${w}` }])
  const visitor = await browserOf()
  await visitor.goto(`/quote/${id}`)
  await expect(visitor.locator('.quote-text')).toHaveText(`Before ${w}`)

  const admin = await browserOf(THE_ADMIN)
  await findInAdminList(admin, w)
  await row(admin, w).getByRole('link', { name: 'Bearbeiten' }).click()
  await heading(admin, `Zitat bearbeiten #${id}`)
  await admin.getByLabel('Zitattext').fill(`After ${w}`)
  await admin.getByLabel('Autor').fill(`New ${w}`)
  await admin.getByLabel('Tags').fill(`keep-${w}, add-${w}`)
  await admin.getByRole('button', { name: 'Speichern' }).click()
  await expect(toast(admin)).toContainText('Gespeichert.')

  await visitor.reload()
  await expect(visitor.locator('.quote-text')).toHaveText(`After ${w}`)
  await expect(visitor.locator('.quote-author')).toHaveText(`New ${w}`)
  await expect(badges(visitor)).toHaveText([`keep-${w}`, `add-${w}`])
  await visitor.getByRole('link', { name: `New ${w}` }).click() // the new author's quotes
  await expect(cards(visitor)).toHaveCount(1)
  await expect(cards(visitor)).toContainText(`After ${w}`)
  expect(await asApiClient(`/api/quotes/${id}`)).toEqual({
    status: 200,
    json: { id, text: `After ${w}`, author: `New ${w}`, tags: [`keep-${w}`, `add-${w}`] },
  })
})

test('U3 a quote the admin deletes is gone for the visitor who has it open, and for the API', async ({ browser, browserOf }) => {
  const w = uid()
  const [id] = await given.quotes(browser, [{ text: `Doomed ${w}` }])
  const visitor = await browserOf()
  await visitor.goto(`/quote/${id}`)
  await expect(visitor.locator('.quote-text')).toHaveText(`Doomed ${w}`)

  const admin = await browserOf(THE_ADMIN)
  await findInAdminList(admin, w)
  admin.once('dialog', (d) => d.accept())
  await row(admin, w).getByRole('button', { name: 'Löschen' }).click()
  await expect(toast(admin)).toContainText('Zitat gelöscht.')

  expect((await visitor.reload())!.status()).toBe(404)
  await expect(visitor.getByText('Keine Zitate gefunden.')).toBeVisible()
  expect(await asApiClient(`/api/quotes/${id}`)).toEqual({ status: 404, json: { error: 'Quote not found' } })
})

test('U4 a tag the admin deletes leaves the visitor\'s tag list and the quote', async ({ browser, browserOf }) => {
  const w = uid()
  const [id] = await given.quotes(browser, [{ text: `Tagged ${w}`, tags: `gone-${w}, stays-${w}` }])
  const visitor = await browserOf()
  await visitor.goto(`/quote/${id}`)
  await badges(visitor).filter({ hasText: `gone-${w}` }).click()
  await expect(cards(visitor)).toHaveCount(1)
  await expect(cards(visitor)).toContainText(`Tagged ${w}`)

  const admin = await browserOf(THE_ADMIN)
  await admin.getByRole('link', { name: 'Tags verwalten', exact: true }).first().click()
  await admin.getByPlaceholder('Tags suchen...').fill(w)
  await main(admin).getByRole('button', { name: 'Suchen' }).click()
  admin.once('dialog', (d) => d.accept())
  await row(admin, `gone-${w}`).getByRole('button', { name: 'Löschen' }).click()
  await expect(toast(admin)).toContainText('Tag gelöscht.')

  await visitor.reload()
  await expect(visitor.getByText('Keine Zitate gefunden.')).toBeVisible()
  await visitor.goto(`/quote/${id}`)
  await expect(visitor.locator('.quote-text')).toHaveText(`Tagged ${w}`)
  await expect(badges(visitor)).toHaveText([`stays-${w}`])
  expect(await asApiClient(`/api/quotes/${id}`)).toMatchObject({ status: 200, json: { tags: [`stays-${w}`] } })
})

test('U5 a link one visitor copies shows another visitor the same list page and the same quote', async ({ browser, browserOf }) => {
  const w = uid()
  const letters = 'ABCDEFGHIJKLMNOPQRSTUV' // 22 authors: two pages of 20, sorted A-Z
  const ids = await given.quotes(
    browser,
    [...letters].map((l) => ({ text: `Shared ${l} ${w}`, author: `${l} Author ${w}`, tags: `shared-${w}` })),
  )
  const one = await browserOf()
  await one.goto(`/quote/${ids[0]}`)
  await badges(one).click()
  await one.getByLabel('Sortieren nach').selectOption('author_az')
  await expect(one).toHaveURL(/sort=author_az/)
  await one.getByRole('navigation', { name: 'Seitennavigation' }).getByRole('link', { name: '2', exact: true }).click()
  await expect(one).toHaveURL(/page=2/)
  const texts = [`Shared U ${w}`, `Shared V ${w}`]
  await expect(one.locator('.main-content .quote-text')).toHaveText(texts)

  const other = await browserOf()
  await other.goto(one.url())
  await expect(other.locator('.main-content .quote-text')).toHaveText(texts)
  await expect(other.getByLabel('Sortieren nach')).toHaveValue('author_az')

  await cards(one).filter({ hasText: `Shared V ${w}` }).getByRole('link', { name: 'Zitatdetails' }).click()
  await expect(one).toHaveURL(/\/quote\/\d+$/)
  await other.goto(one.url())
  await expect(other.locator('.quote-text')).toHaveText(`Shared V ${w}`)
  await expect(other.locator('.quote-author')).toHaveText(`V Author ${w}`)
})
