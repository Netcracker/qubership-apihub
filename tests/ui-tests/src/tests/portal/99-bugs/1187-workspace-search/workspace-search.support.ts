import type { Page } from '@playwright/test'
import type { Autocomplete } from '@shared/components/base'

// Checks the request because finding a workspace past the first page of 100 would need over 100 workspaces on the stand.
export const searchWorkspaceOnServer = async (
  page: Page,
  autocomplete: Autocomplete,
  workspaceName: string,
): Promise<void> => {
  const searchResponse = page.waitForResponse(response => {
    const url = new URL(response.url())
    return response.request().method() === 'GET' &&
      response.ok() &&
      url.pathname.endsWith('/api/v2/packages') &&
      url.searchParams.get('kind') === 'workspace' &&
      url.searchParams.get('textFilter') === workspaceName
  })

  await autocomplete.fill(workspaceName)
  await searchResponse
}
