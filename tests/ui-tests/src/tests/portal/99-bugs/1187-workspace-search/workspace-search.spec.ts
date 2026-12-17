import { test } from '@fixtures'
import { PortalPage } from '@portal/pages/PortalPage'
import { expect } from '@services/expect-decorator'
import {
  P_DSH_DIFF_111_R,
  P_DSH_DIFF_444_R,
  V_DSH_DIFF_1111_1_R,
} from '@test-data/portal'
import { searchWorkspaceOnServer } from './workspace-search.support'

test.describe('Server-side workspace search in the Compare Versions dialog', () => {
  test('P-BUG-1187 Search workspaces on the server and restore the unfiltered list after selection', {
    annotation: { type: 'URL', description: 'https://github.com/Netcracker/qubership-apihub/issues/1187' },
  }, async ({ sysadminPage: page }) => {
    const portalPage = new PortalPage(page)
    const { versionDashboardPage: versionPage } = portalPage
    const { compareSelectDialog: compareDialog } = versionPage
    const initialWorkspace = P_DSH_DIFF_111_R.workspace
    const searchedWorkspace = P_DSH_DIFF_444_R.workspace

    await test.step('Open the Change Dashboards dialog', async () => {
      await portalPage.gotoVersion(V_DSH_DIFF_1111_1_R)
      await versionPage.toolbar.compareMenu.click()
      await versionPage.toolbar.compareMenu.versionsItm.click()
      await compareDialog.changeDashboardsBtn.click()

      await expect(compareDialog.previousWorkspaceAc).toHaveValue(initialWorkspace.name)
    })

    await searchWorkspaceOnServer(page, compareDialog.previousWorkspaceAc, searchedWorkspace.name)

    await test.step('Verify the Previous field lists only the found workspace', async () => {
      await expect(compareDialog.previousWorkspaceAc.getListItem(searchedWorkspace.name)).toBeVisible()
      await expect(compareDialog.previousWorkspaceAc.getListItem(initialWorkspace.name)).toBeHidden()
    })

    await compareDialog.previousWorkspaceAc.getListItem(searchedWorkspace.name).click()

    await test.step('Verify selection resets the search filter of the Previous field', async () => {
      await expect(compareDialog.previousWorkspaceAc).toHaveValue(searchedWorkspace.name)
      await compareDialog.previousWorkspaceAc.click()
      await expect(compareDialog.previousWorkspaceAc.getListItem(initialWorkspace.name)).toBeVisible()
    })

    const currentFieldSearch = searchedWorkspace.name.toLowerCase()
    await searchWorkspaceOnServer(page, compareDialog.currentWorkspaceAc, currentFieldSearch)

    await test.step('Verify the Current field lists only the found workspace', async () => {
      await expect(compareDialog.currentWorkspaceAc.getListItem(searchedWorkspace.name)).toBeVisible()
      await expect(compareDialog.currentWorkspaceAc.getListItem(initialWorkspace.name)).toBeHidden()
    })

    await compareDialog.currentWorkspaceAc.getListItem(searchedWorkspace.name).click()

    await test.step('Verify selection resets the search filter of the Current field', async () => {
      await expect(compareDialog.currentWorkspaceAc).toHaveValue(searchedWorkspace.name)
      await compareDialog.currentWorkspaceAc.click()
      await expect(compareDialog.currentWorkspaceAc.getListItem(initialWorkspace.name)).toBeVisible()
    })
  })
})
