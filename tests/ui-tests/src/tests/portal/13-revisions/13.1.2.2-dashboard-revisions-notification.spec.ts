import { test } from '@fixtures'
import { expect } from '@services/expect-decorator'
import { PortalPage } from '@portal/pages/PortalPage'
import { openWithEventStream, preparePublishingCollaborator } from './publication-notifications.support'
import { SHORT_EXPECT, TICKET_BASE_URL } from '@test-setup'
import { VERSION_OPERATIONS_TAB_REST } from '@portal/entities'
import { D_REV_VAR, V_P_DSH_REV_1_N, V_P_DSH_REV_PREV_N } from '@test-data/portal'

test.describe('13.1.2.2 Dashboard revisions (Publication notification)', () => {

  const testDashboard = D_REV_VAR
  const testVersion = V_P_DSH_REV_1_N

  // The revision number is generated on publish, so only the stable parts of the toast body are pinned down.
  const MSG_REVISION_PUBLISHED_BODY = (version: string): RegExp =>
    new RegExp(`Published @\\d+ revision of ${version} version in (draft|release) status in the `)

  test('[P-CODR-3.1] Publication notification on the "Contracts" tab',
    {
      tag: '@smoke',
      annotation: [
        { type: 'Test Case', description: `${TICKET_BASE_URL}TestCase-A-8423` },
      ],
    },
    async ({ sysadminPage: page, apihubTDM }) => {

      const portalPage = new PortalPage(page)
      const { versionDashboardPage: versionPage } = portalPage
      const { publicationNotifications } = versionPage

      const tdmUser1 = await preparePublishingCollaborator(apihubTDM, testDashboard.packageId)

      await test.step('With revision link clicking', async () => {
        await openWithEventStream(page, () => portalPage.gotoDashboard(testDashboard))

        await test.step('Publish new revision', async () => {
          await tdmUser1.publishVersion(testVersion)
        })

        await versionPage.contractsTab.click()

        const notification = publicationNotifications.notification()
        await expect(notification.mainLocator).toBeVisible()
        await expect(notification.mainLocator).toContainText('New revision published')
        await expect(notification.mainLocator).toContainText(MSG_REVISION_PUBLISHED_BODY(testVersion.version))

        await notification.revisionLnk.click()

        await expect(versionPage.toolbar.versionSlt).toHaveText(testVersion.version)
        await expect(notification.mainLocator).not.toBeVisible()
      })

      await test.step('With "Close" button clicking', async () => {
        await openWithEventStream(page, () => portalPage.gotoDashboard(testDashboard))

        await test.step('Publish new revision', async () => {
          await tdmUser1.publishVersion(testVersion)
        })

        await versionPage.contractsTab.click()

        const notification = publicationNotifications.notification()
        await expect(notification.mainLocator).toBeVisible()

        await notification.closeBtn.click()

        await expect(versionPage.toolbar.versionSlt).toHaveText(testVersion.version)
        await expect(notification.mainLocator).not.toBeVisible()
      })
    })

  test('[P-CODR-3.2] Publication notification on the "API Changes" tab',
    {
      annotation: [
        { type: 'Test Case', description: `${TICKET_BASE_URL}TestCase-A-8423` },
      ],
    },
    async ({ sysadminPage: page, apihubTDM }) => {

      const portalPage = new PortalPage(page)
      const { versionDashboardPage: versionPage } = portalPage
      const { publicationNotifications } = versionPage

      const tdmUser1 = await preparePublishingCollaborator(apihubTDM, testDashboard.packageId)

      await test.step('With revision link clicking', async () => {
        await openWithEventStream(page, () => portalPage.gotoDashboard(testDashboard))

        await test.step('Publish new revision', async () => {
          await tdmUser1.publishVersion(testVersion)
        })

        await versionPage.apiChangesTab.click()

        const notification = publicationNotifications.notification()
        await expect(notification.mainLocator).toBeVisible()

        await notification.revisionLnk.click()

        await expect(versionPage.toolbar.versionSlt).toHaveText(testVersion.version)
      })

      await test.step('With "Close" button clicking', async () => {
        await openWithEventStream(page, () => portalPage.gotoDashboard(testDashboard))

        await test.step('Publish new revision', async () => {
          await tdmUser1.publishVersion(testVersion)
        })

        await versionPage.apiChangesTab.click()

        const notification = publicationNotifications.notification()
        await expect(notification.mainLocator).toBeVisible()

        await notification.closeBtn.click()

        await expect(versionPage.toolbar.versionSlt).toHaveText(testVersion.version)
      })
    })

  test('[P-CODR-3.3] Publication notification on the "Deprecated" tab',
    {
      annotation: [
        { type: 'Test Case', description: `${TICKET_BASE_URL}TestCase-A-8423` },
      ],
    },
    async ({ sysadminPage: page, apihubTDM }) => {

      const portalPage = new PortalPage(page)
      const { versionDashboardPage: versionPage } = portalPage
      const { publicationNotifications } = versionPage

      const tdmUser1 = await preparePublishingCollaborator(apihubTDM, testDashboard.packageId)

      await test.step('With revision link clicking', async () => {
        await openWithEventStream(page, () => portalPage.gotoDashboard(testDashboard))

        await test.step('Publish new revision', async () => {
          await tdmUser1.publishVersion(testVersion)
        })

        await versionPage.deprecatedTab.click()

        const notification = publicationNotifications.notification()
        await expect(notification.mainLocator).toBeVisible()

        await notification.revisionLnk.click()

        await expect(versionPage.toolbar.versionSlt).toHaveText(testVersion.version)
      })

      await test.step('With "Close" button clicking', async () => {
        await openWithEventStream(page, () => portalPage.gotoDashboard(testDashboard))

        await test.step('Publish new revision', async () => {
          await tdmUser1.publishVersion(testVersion)
        })

        await versionPage.deprecatedTab.click()

        const notification = publicationNotifications.notification()
        await expect(notification.mainLocator).toBeVisible()

        await notification.closeBtn.click()

        await expect(versionPage.toolbar.versionSlt).toHaveText(testVersion.version)
      })
    })

  test('[P-CODR-3.4] Publication notification on the "Documents" tab',
    {
      annotation: [
        { type: 'Test Case', description: `${TICKET_BASE_URL}TestCase-A-8423` },
      ],
    },
    async ({ sysadminPage: page, apihubTDM }) => {

      const portalPage = new PortalPage(page)
      const { versionDashboardPage: versionPage } = portalPage
      const { publicationNotifications } = versionPage

      const tdmUser1 = await preparePublishingCollaborator(apihubTDM, testDashboard.packageId)

      await test.step('With revision link clicking', async () => {
        await openWithEventStream(page, () => portalPage.gotoDashboard(testDashboard))

        await test.step('Publish new revision', async () => {
          await tdmUser1.publishVersion(testVersion)
        })

        await versionPage.documentsTab.click()

        const notification = publicationNotifications.notification()
        await expect(notification.mainLocator).toBeVisible()

        await notification.revisionLnk.click()

        await expect(versionPage.toolbar.versionSlt).toHaveText(testVersion.version)
      })

      await test.step('With "Close" button clicking', async () => {
        await openWithEventStream(page, () => portalPage.gotoDashboard(testDashboard))

        await test.step('Publish new revision', async () => {
          await tdmUser1.publishVersion(testVersion)
        })

        await versionPage.documentsTab.click()

        const notification = publicationNotifications.notification()
        await expect(notification.mainLocator).toBeVisible()

        await notification.closeBtn.click()

        await expect(versionPage.toolbar.versionSlt).toHaveText(testVersion.version)
      })
    })

  test('[P-CODR-3.5] Publication notification on the "Overview" tab',
    {
      annotation: [
        { type: 'Test Case', description: `${TICKET_BASE_URL}TestCase-A-8423` },
      ],
    },
    async ({ sysadminPage: page, apihubTDM }) => {

      const portalPage = new PortalPage(page)
      const { versionDashboardPage: versionPage } = portalPage
      const { publicationNotifications } = versionPage

      const tdmUser1 = await preparePublishingCollaborator(apihubTDM, testDashboard.packageId)

      await test.step('With revision link clicking', async () => {
        await openWithEventStream(page, () => portalPage.gotoVersion(testVersion, VERSION_OPERATIONS_TAB_REST))

        await test.step('Publish new revision', async () => {
          await tdmUser1.publishVersion(testVersion)
        })

        await versionPage.overviewTab.click()

        const notification = publicationNotifications.notification()
        await expect(notification.mainLocator).toBeVisible()

        await notification.revisionLnk.click()

        await expect(versionPage.toolbar.versionSlt).toHaveText(testVersion.version)
      })

      await test.step('With "Close" button clicking', async () => {
        await openWithEventStream(page, () => portalPage.gotoVersion(testVersion, VERSION_OPERATIONS_TAB_REST))

        await test.step('Publish new revision', async () => {
          await tdmUser1.publishVersion(testVersion)
        })

        await versionPage.overviewTab.click()

        const notification = publicationNotifications.notification()
        await expect(notification.mainLocator).toBeVisible()

        await notification.closeBtn.click()

        await expect(versionPage.toolbar.versionSlt).toHaveText(testVersion.version)
      })
    })

  test('[P-CODR-3.6] Publication notification on the "Settings" page',
    {
      tag: '@smoke',
      annotation: [
        { type: 'Test Case', description: `${TICKET_BASE_URL}TestCase-A-8423` },
      ],
    },
    async ({ sysadminPage: page, apihubTDM }) => {

      const portalPage = new PortalPage(page)
      const { versionDashboardPage: versionPage } = portalPage
      const { publicationNotifications } = versionPage

      const tdmUser1 = await preparePublishingCollaborator(apihubTDM, testDashboard.packageId)

      await test.step('Settings page', async () => {

        await openWithEventStream(page, () => portalPage.gotoDashboard(testDashboard))

        await test.step('Publish new revision', async () => {
          await tdmUser1.publishVersion(testVersion)
        })

        await versionPage.toolbar.settingsBtn.click()
        await portalPage.waitForTimeout(SHORT_EXPECT)

        // The publication notification is global: it is shown on the package settings page too
        await expect(publicationNotifications.notification().mainLocator).toBeVisible()
      })
    })

  test('[P-CODR-3.7] Publication notification on the "Comparison" page',
    {
      tag: '@smoke',
      annotation: [
        { type: 'Test Case', description: `${TICKET_BASE_URL}TestCase-A-8423` },
      ],
    },
    async ({ sysadminPage: page, apihubTDM }) => {

      const portalPage = new PortalPage(page)
      const { versionDashboardPage: versionPage } = portalPage
      const { compareSelectDialog } = versionPage
      const { publicationNotifications } = versionPage

      const tdmUser1 = await preparePublishingCollaborator(apihubTDM, testDashboard.packageId)

      await test.step('Comparison page', async () => {

        await openWithEventStream(page, () => portalPage.gotoDashboard(testDashboard))

        await test.step('Publish new revision', async () => {
          await tdmUser1.publishVersion(testVersion)
        })

        await versionPage.toolbar.compareMenu.click()
        await versionPage.toolbar.compareMenu.revisionsItm.click()
        await compareSelectDialog.fillForm({ previousRevision: '@1' })
        await compareSelectDialog.compareBtn.click()

        await portalPage.waitForTimeout(SHORT_EXPECT)

        // The publication notification is global: it is shown on the comparison page too
        await expect(publicationNotifications.notification().mainLocator).toBeVisible()
      })
    })

  test('[P-CODR-3.8-N] Publication notification on the "Contracts" tab when a specific revision is opened',
    {
      tag: '@smoke',
      annotation: { type: 'Test Case', description: `${TICKET_BASE_URL}TestCase-A-8423` },
    },
    async ({ sysadminPage: page, apihubTDM }) => {

      const portalPage = new PortalPage(page)
      const { versionDashboardPage: versionPage } = portalPage
      const { publicationNotifications } = versionPage

      const tdmUser1 = await preparePublishingCollaborator(apihubTDM, testDashboard.packageId)

      await openWithEventStream(page, () => portalPage.gotoVersion({ ...testVersion, version: `${testVersion.version}@1` }))

      await test.step('Publish new revision', async () => {
        await tdmUser1.publishVersion(testVersion)
      })

      await versionPage.contractsTab.click()

      await portalPage.waitForTimeout(SHORT_EXPECT)

      // The notification is informational and does not navigate away from the opened revision
      const notification = publicationNotifications.notification()
      await expect(notification.mainLocator).toBeVisible()
      await expect(versionPage.toolbar.versionSlt).toContainText('@1')
    })

  test('[P-CODR-3.9-N] Publication notification on the "API Changes" tab when a specific revision is opened',
    {
      annotation: { type: 'Test Case', description: `${TICKET_BASE_URL}TestCase-A-8423` },
    },
    async ({ sysadminPage: page, apihubTDM }) => {

      const portalPage = new PortalPage(page)
      const { versionDashboardPage: versionPage } = portalPage
      const { publicationNotifications } = versionPage

      const tdmUser1 = await preparePublishingCollaborator(apihubTDM, testDashboard.packageId)

      await openWithEventStream(page, () => portalPage.gotoVersion({ ...testVersion, version: `${testVersion.version}@1` }))

      await test.step('Publish new revision', async () => {
        await tdmUser1.publishVersion(testVersion)
      })

      await versionPage.apiChangesTab.click()

      await portalPage.waitForTimeout(SHORT_EXPECT)

      await expect(publicationNotifications.notification().mainLocator).toBeVisible()
    })

  test('[P-CODR-3.10-N] Publication notification on the "Deprecated" tab when a specific revision is opened',
    {
      annotation: { type: 'Test Case', description: `${TICKET_BASE_URL}TestCase-A-8423` },
    },
    async ({ sysadminPage: page, apihubTDM }) => {

      const portalPage = new PortalPage(page)
      const { versionDashboardPage: versionPage } = portalPage
      const { publicationNotifications } = versionPage

      const tdmUser1 = await preparePublishingCollaborator(apihubTDM, testDashboard.packageId)

      await openWithEventStream(page, () => portalPage.gotoVersion({ ...testVersion, version: `${testVersion.version}@1` }))

      await test.step('Publish new revision', async () => {
        await tdmUser1.publishVersion(testVersion)
      })

      await versionPage.deprecatedTab.click()

      await portalPage.waitForTimeout(SHORT_EXPECT)

      await expect(publicationNotifications.notification().mainLocator).toBeVisible()
    })

  test('[P-CODR-3.11-N] Publication notification on the "Documents" tab when a specific revision is opened',
    {
      annotation: { type: 'Test Case', description: `${TICKET_BASE_URL}TestCase-A-8423` },
    },
    async ({ sysadminPage: page, apihubTDM }) => {

      const portalPage = new PortalPage(page)
      const { versionDashboardPage: versionPage } = portalPage
      const { publicationNotifications } = versionPage

      const tdmUser1 = await preparePublishingCollaborator(apihubTDM, testDashboard.packageId)

      await openWithEventStream(page, () => portalPage.gotoVersion({ ...testVersion, version: `${testVersion.version}@1` }))

      await test.step('Publish new revision', async () => {
        await tdmUser1.publishVersion(testVersion)
      })

      await versionPage.documentsTab.click()

      await portalPage.waitForTimeout(SHORT_EXPECT)

      await expect(publicationNotifications.notification().mainLocator).toBeVisible()
    })

  test('[P-CODR-3.12-N] Publication notification on the "Overview" tab when a specific revision is opened',
    {
      annotation: { type: 'Test Case', description: `${TICKET_BASE_URL}TestCase-A-8423` },
    },
    async ({ sysadminPage: page, apihubTDM }) => {

      const portalPage = new PortalPage(page)
      const { versionDashboardPage: versionPage } = portalPage
      const { publicationNotifications } = versionPage

      const tdmUser1 = await preparePublishingCollaborator(apihubTDM, testDashboard.packageId)

      await openWithEventStream(page, () => portalPage.gotoVersion({ ...testVersion, version: `${testVersion.version}@1` },
        VERSION_OPERATIONS_TAB_REST))

      await test.step('Publish new revision', async () => {
        await tdmUser1.publishVersion(testVersion)
      })

      await versionPage.overviewTab.click()

      await portalPage.waitForTimeout(SHORT_EXPECT)

      await expect(publicationNotifications.notification().mainLocator).toBeVisible()
    })

  test('[P-CODR-3.13-N] Publication notification on the "Settings" page when a specific revision is opened',
    {
      annotation: { type: 'Test Case', description: `${TICKET_BASE_URL}TestCase-A-8423` },
    },
    async ({ sysadminPage: page, apihubTDM }) => {

      const portalPage = new PortalPage(page)
      const { versionDashboardPage: versionPage } = portalPage
      const { publicationNotifications } = versionPage

      const tdmUser1 = await preparePublishingCollaborator(apihubTDM, testDashboard.packageId)

      await openWithEventStream(page, () => portalPage.gotoVersion({ ...testVersion, version: `${testVersion.version}@1` }))

      await test.step('Publish new revision', async () => {
        await tdmUser1.publishVersion(testVersion)
      })

      await versionPage.toolbar.settingsBtn.click()
      await portalPage.waitForTimeout(SHORT_EXPECT)

      await expect(publicationNotifications.notification().mainLocator).toBeVisible()
    })

  test('[P-CODR-3.14-N] Publication notification on the "Comparison" page when a specific revision is opened',
    {
      annotation: { type: 'Test Case', description: `${TICKET_BASE_URL}TestCase-A-8423` },
    },
    async ({ sysadminPage: page, apihubTDM }) => {

      const portalPage = new PortalPage(page)
      const { versionDashboardPage: versionPage } = portalPage
      const { compareSelectDialog } = versionPage
      const { publicationNotifications } = versionPage

      const tdmUser1 = await preparePublishingCollaborator(apihubTDM, testDashboard.packageId)

      await openWithEventStream(page, () => portalPage.gotoVersion({ ...testVersion, version: `${testVersion.version}@1` }))

      await test.step('Publish new revision', async () => {
        await tdmUser1.publishVersion(testVersion)
      })

      await versionPage.toolbar.compareMenu.click()
      await versionPage.toolbar.compareMenu.revisionsItm.click()
      await compareSelectDialog.fillForm({ previousRevision: '@2' })
      await compareSelectDialog.compareBtn.click()

      await portalPage.waitForTimeout(SHORT_EXPECT)

      await expect(publicationNotifications.notification().mainLocator).toBeVisible()
    })

  test('[P-CODR-3.15] Publication notification when a new version is published',
    {
      annotation: { type: 'Test Case', description: `${TICKET_BASE_URL}TestCase-A-8423` },
    },
    async ({ sysadminPage: page, apihubTDM }) => {

      const portalPage = new PortalPage(page)
      const { versionDashboardPage: versionPage } = portalPage
      const { publicationNotifications } = versionPage

      const tdmUser1 = await preparePublishingCollaborator(apihubTDM, testDashboard.packageId)

      // A fresh version key per attempt: a retry would otherwise publish revision 2 of the same version and
      // produce a new-revision event instead of the new-version one.
      const newVersion = { ...V_P_DSH_REV_PREV_N, version: `${V_P_DSH_REV_PREV_N.version}.${test.info().retry + 1}` }

      await openWithEventStream(page, () => portalPage.gotoDashboard(testDashboard))

      await test.step('Publish new version', async () => {
        await tdmUser1.publishVersion(newVersion)
      })

      const notification = publicationNotifications.notification()
      await expect(notification.mainLocator).toBeVisible()
      await expect(notification.mainLocator).toContainText('New version published')
      await expect(notification.mainLocator).toContainText(`Published ${newVersion.version} version in`)

      await test.step('With version link clicking', async () => {
        await notification.versionLnk(newVersion.version).click()

        await expect(versionPage.toolbar.versionSlt).toHaveText(newVersion.version)
        await expect(notification.mainLocator).not.toBeVisible()
      })
    })
})
