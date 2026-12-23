import { registerVersionFiles, test } from '@fixtures'
import { PortalPage } from '@portal/pages/PortalPage'
import { expect } from '@services/expect-decorator'
import { FILE_P_PETSTORE30 } from '@test-data/portal/files'
import { VAR_GR } from '@test-data/portal/groups'
import { Package, type Version } from '@test-data/props'
import { HOOK_PUBLISH_TIMEOUT } from '@test-setup'

test.describe('Version labels in Activity History', () => {
  const NEW_LABEL = 'new-label'
  const MSG_LABEL_CHANGE = `Changed version labels from [] to [${NEW_LABEL}]`
  const PKG_ACTIVITY_LABELS_N = new Package({ name: 'Activity-History-Labels', alias: 'PKACTLABELS', parent: VAR_GR })

  test.beforeAll(async ({ apihubTDM }) => {
    await apihubTDM.createPackage(PKG_ACTIVITY_LABELS_N)
  })

  test('P-BUG-1329 Show version label changes in Activity History', {
    annotation: { type: 'URL', description: 'https://github.com/Netcracker/qubership-apihub/issues/1329' },
  }, async ({ sysadminPage: page, apihubTDM, usedResources }) => {
    test.setTimeout(HOOK_PUBLISH_TIMEOUT)
    const version: Version = {
      pkg: PKG_ACTIVITY_LABELS_N,
      version: `activity-labels-${test.info().retry}`,
      status: 'draft',
      files: [{ file: FILE_P_PETSTORE30 }],
    }
    registerVersionFiles(usedResources, version)
    await apihubTDM.publishVersion(version)

    const portalPage = new PortalPage(page)
    const { versionPackagePage } = portalPage
    const { versionsTab } = versionPackagePage.packageSettingsPage
    const { activityHistoryTab } = versionPackagePage.overviewTab
    const versionRow = versionsTab.getVersionRow(version.version)

    await portalPage.gotoVersion(version)
    await versionPackagePage.toolbar.settingsBtn.click()
    await versionsTab.click()

    await test.step('Add a version label', async () => {
      await versionRow.openEditVersionDialog()
      await versionsTab.editVersionDialog.fillForm({ labels: [NEW_LABEL] })
      await versionsTab.editVersionDialog.saveBtn.click()
    })
    await expect(versionRow.labelsCell).toHaveText(NEW_LABEL)

    await versionRow.versionLink.click()
    await activityHistoryTab.click()

    const record = activityHistoryTab.getHistoryRecord(`to [${NEW_LABEL}] for ${version.version} version`)
    await expect(record.message).toHaveText(`${MSG_LABEL_CHANGE} for ${version.version} version of ${PKG_ACTIVITY_LABELS_N.name} package`)
  })
})
