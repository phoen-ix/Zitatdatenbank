import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

import type { Browser, BrowserContext, Page } from '@playwright/test'

import {
  addQuotes,
  ADMIN_PASSWORD,
  ADMIN_STATE,
  ADMIN_USERNAME,
  css,
  expect,
  heading,
  login,
  saveTheme,
  test as base,
  themesTab,
  toast,
  uid,
  watch,
  type NewQuote,
} from '../support'

/* Use cases: a chain in which one person hands something to another - a quote,
 * a setting, a theme, a backup, a link - and the next person USES it
 * (COVERAGE.c.md).
 *
 * The other specs read what the admin did in the admin's own browser, from a
 * stored session, with the quotes put in through the form's POST: what one
 * person produced was rarely what the next one saw (audit 2026-11-22).
 *
 * The rules here, pinned by tests/test_test_hygiene.py:
 * - Every person acts in a browser of their own (`browserOf`); the admin signs
 *   in through the FORM (`browserOf(THE_ADMIN)`).
 * - What is handed over is the SAME thing that is used: the quote, setting or
 *   backup the admin made in the UI, the downloaded file, the link on a
 *   visitor's screen.
 * - The outcome is read on the affected person's screen.
 * - A use-case spec calls no API and imports only `./lib`. Facts a use case is
 *   not about (quotes already on the site) come from `given`, the one place
 *   that posts. Two exceptions, by nature: an API client is a program, so
 *   `asApiClient` reads what the API tells it; the operator works on the
 *   server, so `operator` runs there. */

export { css, expect, heading, saveTheme, themesTab, toast, uid }

export interface Person {
  username: string
  password: string
}

/** The admin the stack starts with. Signs in through the form like everyone else. */
export const THE_ADMIN: Person = { username: ADMIN_USERNAME, password: ADMIN_PASSWORD }

export const test = base.extend<{ browserOf: (who?: Person) => Promise<Page> }>({
  /** A person's own browser - their own cookies - watched for errors like the
   * test's page; signed in through the form, on the dashboard, when `who` is given. */
  browserOf: async ({ browser, baseURL, problems }, use) => {
    const opened: BrowserContext[] = []
    await use(async (who) => {
      const ctx = await browser.newContext({ baseURL })
      opened.push(ctx)
      watch(ctx, problems)
      const page = await ctx.newPage()
      if (who) {
        await login(page, '/login', who.username, who.password)
        await heading(page, 'Admin-Dashboard')
      }
      return page
    })
    for (const ctx of opened) await ctx.close()
  },
})

/** Background facts: what a use case needs but is not about. Never the act
 * under test, and never the check of its outcome. */
export const given = {
  /** Quotes already on the site (the admin form's POST, from the stored admin session); their ids. */
  quotes: async (browser: Browser, quotes: NewQuote[]): Promise<number[]> => {
    const ctx = await browser.newContext({ baseURL: test.info().project.use.baseURL, storageState: ADMIN_STATE })
    try {
      return await addQuotes(await ctx.newPage(), quotes)
    } finally {
      await ctx.close()
    }
  },
}

/** What a program reading the public API is told for `path`: its answer is what it sees. */
export async function asApiClient(path: string): Promise<{ status: number; json: unknown }> {
  const res = await fetch(new URL(path, test.info().project.use.baseURL))
  return { status: res.status, json: await res.json() }
}

const WEB = process.env.DOCS_WEB_CONTAINER ?? 'zitatdatenbank_e2e-web'

export const operator = {
  /** Copies a file into the server's ./backups (the stack's /backups) under `name`. */
  putBackup: (file: string, name: string): void => {
    execFileSync('docker', ['exec', '-i', WEB, 'sh', '-c', 'cat > "/backups/$0"', name], { input: readFileSync(file) })
  },
}
