/* eslint-disable ui-testing/no-browser-commands-in-tests */
import { test } from '@fixtures'
import type { Page } from '@playwright/test'

/** Makes every request to start a discovery fail with status 500 and the given message. */
export const mockFailedDiscoveryStart = async (page: Page, message: string): Promise<void> => {
  await test.step('Mock a discovery that cannot start', async () => {
    await page.route('**/workspaces/*/discover', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message }),
      })
    })
  })
}
