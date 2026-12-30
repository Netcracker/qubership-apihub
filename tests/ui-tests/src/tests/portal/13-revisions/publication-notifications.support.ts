import type { Page } from '@playwright/test'
import { createApihubTDM } from '@services/test-data-manager'
import type { ApihubTestDataManager } from '@services/test-data-manager'
import { TEST_USER_1 } from '@test-data'

// The events contract does not deliver a publication to its author (PR #1192), so a collaborator account
// publishes while the sysadmin browser observes. Returns the collaborator TDM for publishing.
export async function preparePublishingCollaborator(
  apihubTDM: ApihubTestDataManager,
  packageId: string,
): Promise<ApihubTestDataManager> {
  const collaboratorTDM = await createApihubTDM(TEST_USER_1)
  await apihubTDM.addMembersToPackage({
    packageId: packageId,
    emails: [TEST_USER_1.email],
    roleIds: ['editor'],
  })
  return collaboratorTDM
}

// Events are not replayed, so a test can publish only after the page has opened the stream.
// page.goto returns on load, but the Portal opens the stream only after the package is loaded:
// waiting for the events response here closes the race between navigation and publication.
export async function openWithEventStream(page: Page, open: () => Promise<void>): Promise<void> {
  const streamOpened = page.waitForResponse(response => response.url().endsWith('/events') && response.ok())
  await open()
  await streamOpened
}
