import type { Locator } from '@playwright/test'
// Shared setup for the browser tests: a pinned clock, a clean mock server state, and the board opened on a scenario.

import { expect, type Page, test as base } from '@playwright/test'

// The same moment for the mock server (PR_BOARD_MOCK_NOW) and the page clock, so ages never drift.
export const MOCK_NOW = '2026-10-28T12:00:00Z'
export const E2E_PORT = 5174
export const TOKEN_KEY = 'apihub-pr-board.token'
export const SETTINGS_KEY = 'apihub-pr-board.settings'
const WIZARD_KEY = 'apihub-pr-board.wizard'

interface BoardOptions {
  // A prs.json scenario id from the DEV panel; "mixed" (typical board and corner cases) by default.
  report?: string
  // A Refresh scenario id; "ok" by default.
  refresh?: string
  // The URL query, without "?".
  query?: string
}

async function setScenarios(page: Page, report: string, refresh: string): Promise<void> {
  const response = await page.request.post('/__dev/state', { data: { report, refresh } })
  expect(response.ok()).toBe(true)
}

// Opens the board on a scenario and waits until the table has left the loading state.
export async function openBoard(
  page: Page,
  { report = 'mixed', refresh = 'ok', query = '' }: BoardOptions = {},
): Promise<void> {
  await setScenarios(page, report, refresh)
  await page.goto(query ? `/?${query}` : '/')
  await expect(page.getByText('Loading pull requests…')).toHaveCount(0)
}

// Every test gets a fixed clock, the default scenarios, and a list of uncaught page errors to assert on.
export const test = base.extend<{ pageErrors: string[] }>({
  pageErrors: async ({ page }, use) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await use(errors)
  },
  page: async ({ page }, use) => {
    await page.clock.setFixedTime(MOCK_NOW)
    // The setup wizard opens on a first visit; the tests of other areas start past it.
    await page.addInitScript((key) => {
      if (!sessionStorage.getItem('first-visit')) {
        localStorage.setItem(key, 'done')
      }
    }, WIZARD_KEY)
    // The DEV panel is dev tooling, not part of the board, and it covers the bottom-right corner.
    await page.addInitScript(() =>
      document.addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style')
        style.textContent = '#dev-panel { display: none !important; }'
        document.head.append(style)
      })
    )
    await use(page)
    await setScenarios(page, 'mixed', 'ok')
  },
})

export { expect }

// The mock accepts any token, so browser tests use one fixed value.
export async function withToken(page: Page): Promise<void> {
  await page.addInitScript((key) => localStorage.setItem(key, 'mock-token'), TOKEN_KEY)
}

export async function openSettings(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: /^Settings/ }).click()
  return page.getByRole('dialog', { name: 'Settings' })
}

export async function tileCount(page: Page, label: string): Promise<number> {
  return Number(await page.locator('.tile').filter({ hasText: label }).locator('.count').textContent())
}

// Takes back the "wizard done" the shared setup writes, for the first load only, as on a first visit.
export async function firstVisit(page: Page): Promise<void> {
  await page.addInitScript((key) => {
    if (sessionStorage.getItem('first-visit')) {
      return
    }
    sessionStorage.setItem('first-visit', '1')
    localStorage.removeItem(key)
  }, WIZARD_KEY)
}

// Shows every PR in the data: all authors, drafts included.
export const ALL = 'authors=all&draft=all'

export function rows(page: Page): Locator {
  return page.locator('.board > tbody > tr')
}

// Opens the corner cases narrowed to the PR whose title holds the given words.
export async function onlyCase(page: Page, title: string): Promise<Locator> {
  await openBoard(page, { report: 'corner', query: `${ALL}&q=${encodeURIComponent(title)}` })
  await expect(rows(page)).toHaveCount(1)
  return rows(page).first()
}

export function readStorage(page: Page, key: string): Promise<string | null> {
  return page.evaluate((key) => localStorage.getItem(key), key)
}

export async function readStoredJson<T>(page: Page, key: string, fallback?: string): Promise<T> {
  const stored = await readStorage(page, key)
  return JSON.parse((fallback === undefined ? stored : stored || fallback)!) as T
}

// PR numbers of the visible rows, top to bottom.
export async function numbers(page: Page): Promise<number[]> {
  const cells = await page.locator('.board > tbody > tr > td.c-num').allTextContents()
  return cells.map((text) => Number(text.replace('#', '')))
}

// The current URL query as an object, for checks on the view state.
export function query(page: Page): Record<string, string> {
  return Object.fromEntries(new URL(page.url()).searchParams)
}
