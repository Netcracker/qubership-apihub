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
