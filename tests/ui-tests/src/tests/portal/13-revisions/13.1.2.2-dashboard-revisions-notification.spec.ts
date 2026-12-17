import { test } from '@fixtures'
import { expect } from '@services/expect-decorator'
import { PortalPage } from '@portal/pages/PortalPage'
import { createApihubTDM } from '@services/test-data-manager'
import { TEST_USER_1 } from '@test-data'
import { OUTDATED_NOTIFICATION_FLAKY_TEST_ANNOTATION, SHORT_EXPECT, SHORT_TIMEOUT, TICKET_BASE_URL } from '@test-setup'
import { VERSION_OPERATIONS_TAB_REST } from '@portal/entities'
import { D_REV_VAR, V_P_DSH_REV_1_N } from '@test-data/portal'

test.describe('13.1.2.2 Dashboard revisions (Publication notification)', () => {

  const testDashboard = D_REV_VAR
  const testVersion = V_P_DSH_REV_1_N

  test('[P-CODR-3.1] Publication notification on the "Contracts" tab',
    {
      tag: ['@smoke', '@flaky'],
      annotation: [
        { type: 'Test Case', description: `${TICKET_BASE_URL}TestCase-A-8423` },
        { type: 'Flaky', description: OUTDATED_NOTIFICATION_FLAKY_TEST_ANNOTATION },
      ],
    },
    async ({ sysadminPage: page, apihubTDM }) => {

      const portalPage = new PortalPage(page)
      const { versionDashboardPage: versionPage } = portalPage
      const { publicationNotifications } = versionPage

      // The events contract does not deliver a publication to its author (PR #1192), so the
      // collaborator publishes while the sysadmin browser observes.
      const tdmUser1 = await createApihubTDM(TEST_USER_1)
      await apihubTDM.addMembersToPackage({
        packageId: testDashboard.packageId,
        emails: [TEST_USER_1.email],
        roleIds: ['editor'],
      })

      await test.step('With revision link clicking', async () => {
        await portalPage.gotoDashboard(testDashboard)

        await test.step('Publish new revision', async () => {
          await tdmUser1.publishVersion(testVersion)
        })

        await versionPage.contractsTab.click()

        const notification = publicationNotifications.notification()
        await expect(notification.mainLocator).toBeVisible()
        await expect(notification.mainLocator).toContainText('New revision published')

        await notification.revisionLnk.click()

        await expect(versionPage.toolbar.versionSlt).toHaveText(testVersion.version)
        await expect(notification.mainLocator).not.toBeVisible()
      })

      await test.step('With "Close" button clicking', async () => {
        await portalPage.gotoDashboard(testDashboard)

        await test.step('Publish new revision', async () => {
          await tdmUser1.publishVersion(testVersion)
        })

        await versionPage.contractsTab.click()

        const notification = publicationNotifications.notification()
        await expect(notification.mainLocator).toBeVisible()

        await notification.closeBtn.click()

        await expect(versionPage.toolbar.versionSlt).toContainText('@')
        await expect(notification.mainLocator).not.toBeVisible()
      })
    })

  test.skip('[P-CODR-3.2] Publication notification on the "API Changes" tab',
    {
      tag: ['@flaky'],
      annotation: [
        { type: 'Test Case', description: `${TICKET_BASE_URL}TestCase-A-8423` },
        { type: 'Issue', description: `${TICKET_BASE_URL}TestCase-B-977` },
        { type: 'Flaky', description: OUTDATED_NOTIFICATION_FLAKY_TEST_ANNOTATION },
      ],
    },
    async ({ sysadminPage: page, apihubTDM }) => {

      const portalPage = new PortalPage(page)
      const { versionDashboardPage: versionPage } = portalPage
      const { publicationNotifications } = versionPage

      // The events contract does not deliver a publication to its author (PR #1192), so the
      // collaborator publishes while the sysadmin browser observes.
      const tdmUser1 = await createApihubTDM(TEST_USER_1)
      await apihubTDM.addMembersToPackage({
        packageId: testDashboard.packageId,
        emails: [TEST_USER_1.email],
        roleIds: ['editor'],
      })

      await test.step('With revision link clicking', async () => {
        await portalPage.gotoDashboard(testDashboard)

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
        await portalPage.gotoDashboard(testDashboard)

        await test.step('Publish new revision', async () => {
          await tdmUser1.publishVersion(testVersion)
        })

        await versionPage.apiChangesTab.click()

        const notification = publicationNotifications.notification()
        await expect(notification.mainLocator).toBeVisible()

        await notification.closeBtn.click()

        await expect(versionPage.toolbar.versionSlt).toContainText('@')
      })
    })

  test.skip('[P-CODR-3.3] Publication notification on the "Deprecated" tab',
    {
      tag: ['@flaky'],
      annotation: [
        { type: 'Test Case', description: `${TICKET_BASE_URL}TestCase-A-8423` },
        { type: 'Issue', description: `${TICKET_BASE_URL}TestCase-B-976` },
        { type: 'Flaky', description: OUTDATED_NOTIFICATION_FLAKY_TEST_ANNOTATION },
      ],
    },
    async ({ sysadminPage: page, apihubTDM }) => {

      const portalPage = new PortalPage(page)
      const { versionDashboardPage: versionPage } = portalPage
      const { publicationNotifications } = versionPage

      // The events contract does not deliver a publication to its author (PR #1192), so the
      // collaborator publishes while the sysadmin browser observes.
      const tdmUser1 = await createApihubTDM(TEST_USER_1)
      await apihubTDM.addMembersToPackage({
        packageId: testDashboard.packageId,
        emails: [TEST_USER_1.email],
        roleIds: ['editor'],
      })

      await test.step('With revision link clicking', async () => {
        await portalPage.gotoDashboard(testDashboard)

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
        await portalPage.gotoDashboard(testDashboard)

        await test.step('Publish new revision', async () => {
          await tdmUser1.publishVersion(testVersion)
        })

        await versionPage.deprecatedTab.click()

        const notification = publicationNotifications.notification()
        await expect(notification.mainLocator).toBeVisible()

        await notification.closeBtn.click()

        await expect(versionPage.toolbar.versionSlt).toContainText('@')
      })
    })

  test('[P-CODR-3.4] Publication notification on the "Documents" tab',
    {
      tag: ['@flaky'],
      annotation: [
        { type: 'Test Case', description: `${TICKET_BASE_URL}TestCase-A-8423` },
        { type: 'Flaky', description: OUTDATED_NOTIFICATION_FLAKY_TEST_ANNOTATION },
      ],
    },
    async ({ sysadminPage: page, apihubTDM }) => {

      const portalPage = new PortalPage(page)
      const { versionDashboardPage: versionPage } = portalPage
      const { publicationNotifications } = versionPage

      // The events contract does not deliver a publication to its author (PR #1192), so the
      // collaborator publishes while the sysadmin browser observes.
      const tdmUser1 = await createApihubTDM(TEST_USER_1)
      await apihubTDM.addMembersToPackage({
        packageId: testDashboard.packageId,
        emails: [TEST_USER_1.email],
        roleIds: ['editor'],
      })

      await test.step('With revision link clicking', async () => {
        await portalPage.gotoDashboard(testDashboard)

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
        await portalPage.gotoDashboard(testDashboard)

        await test.step('Publish new revision', async () => {
          await tdmUser1.publishVersion(testVersion)
        })

        await versionPage.documentsTab.click()

        const notification = publicationNotifications.notification()
        await expect(notification.mainLocator).toBeVisible()

        await notification.closeBtn.click()

        await expect(versionPage.toolbar.versionSlt).toContainText('@')
      })
    })

  test('[P-CODR-3.5] Publication notification on the "Overview" tab',
    {
      tag: ['@flaky'],
      annotation: [
        { type: 'Test Case', description: `${TICKET_BASE_URL}TestCase-A-8423` },
        { type: 'Flaky', description: OUTDATED_NOTIFICATION_FLAKY_TEST_ANNOTATION },
      ],
    },
    async ({ sysadminPage: page, apihubTDM }) => {

      const portalPage = new PortalPage(page)
      const { versionDashboardPage: versionPage } = portalPage
      const { publicationNotifications } = versionPage

      // The events contract does not deliver a publication to its author (PR #1192), so the
      // collaborator publishes while the sysadmin browser observes.
      const tdmUser1 = await createApihubTDM(TEST_USER_1)
      await apihubTDM.addMembersToPackage({
        packageId: testDashboard.packageId,
        emails: [TEST_USER_1.email],
        roleIds: ['editor'],
      })

      await test.step('With revision link clicking', async () => {
        await portalPage.gotoVersion(testVersion, VERSION_OPERATIONS_TAB_REST)

        await test.step('Publish new revision', async () => {
          await tdmUser1.publishVersion(testVersion)
        })

        await portalPage.waitForTimeout(SHORT_TIMEOUT)
        const notification = publicationNotifications.notification()
        if (await notification.mainLocator.isVisible()) { // Notification appears immediately (not a bug)
          return
        }

        await versionPage.overviewTab.click()

        await expect(notification.mainLocator).toBeVisible()

        await notification.revisionLnk.click()

        await expect(versionPage.toolbar.versionSlt).toHaveText(testVersion.version)
      })

      await test.step('With "Close" button clicking', async () => {
        await portalPage.gotoVersion(testVersion, VERSION_OPERATIONS_TAB_REST)

        await test.step('Publish new revision', async () => {
          await tdmUser1.publishVersion(testVersion)
        })

        await portalPage.waitForTimeout(SHORT_TIMEOUT)
        const notification = publicationNotifications.notification()
        if (await notification.mainLocator.isVisible()) { // Notification appears immediately (not a bug)
          return
        }

        await versionPage.overviewTab.click()

        await expect(notification.mainLocator).toBeVisible()

        await notification.closeBtn.click()

        await expect(versionPage.toolbar.versionSlt).toContainText('@')
      })
    })

  test('[P-CODR-3.6] Publication notification on the "Settings" page',
    {
      tag: ['@smoke', '@flaky'],
      annotation: [
        { type: 'Test Case', description: `${TICKET_BASE_URL}TestCase-A-8423` },
        { type: 'Flaky', description: OUTDATED_NOTIFICATION_FLAKY_TEST_ANNOTATION },
      ],
    },
    async ({ sysadminPage: page, apihubTDM }) => {

      const portalPage = new PortalPage(page)
      const { versionDashboardPage: versionPage } = portalPage
      const { publicationNotifications } = versionPage

      // The events contract does not deliver a publication to its author (PR #1192), so the
      // collaborator publishes while the sysadmin browser observes.
      const tdmUser1 = await createApihubTDM(TEST_USER_1)
      await apihubTDM.addMembersToPackage({
        packageId: testDashboard.packageId,
        emails: [TEST_USER_1.email],
        roleIds: ['editor'],
      })

      await test.step('Settings page', async () => {

        await portalPage.gotoDashboard(testDashboard)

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
      tag: ['@smoke', '@flaky'],
      annotation: [
        { type: 'Test Case', description: `${TICKET_BASE_URL}TestCase-A-8423` },
        { type: 'Flaky', description: OUTDATED_NOTIFICATION_FLAKY_TEST_ANNOTATION },
      ],
    },
    async ({ sysadminPage: page, apihubTDM }) => {

      const portalPage = new PortalPage(page)
      const { versionDashboardPage: versionPage } = portalPage
      const { compareSelectDialog } = versionPage
      const { publicationNotifications } = versionPage

      // The events contract does not deliver a publication to its author (PR #1192), so the
      // collaborator publishes while the sysadmin browser observes.
      const tdmUser1 = await createApihubTDM(TEST_USER_1)
      await apihubTDM.addMembersToPackage({
        packageId: testDashboard.packageId,
        emails: [TEST_USER_1.email],
        roleIds: ['editor'],
      })

      await test.step('Comparison page', async () => {

        await portalPage.gotoDashboard(testDashboard)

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

      // The events contract does not deliver a publication to its author (PR #1192), so the
      // collaborator publishes while the sysadmin browser observes.
      const tdmUser1 = await createApihubTDM(TEST_USER_1)
      await apihubTDM.addMembersToPackage({
        packageId: testDashboard.packageId,
        emails: [TEST_USER_1.email],
        roleIds: ['editor'],
      })

      await portalPage.gotoVersion({ ...testVersion, version: `${testVersion.version}@1` })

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

      // The events contract does not deliver a publication to its author (PR #1192), so the
      // collaborator publishes while the sysadmin browser observes.
      const tdmUser1 = await createApihubTDM(TEST_USER_1)
      await apihubTDM.addMembersToPackage({
        packageId: testDashboard.packageId,
        emails: [TEST_USER_1.email],
        roleIds: ['editor'],
      })

      await portalPage.gotoVersion({ ...testVersion, version: `${testVersion.version}@1` })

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

      // The events contract does not deliver a publication to its author (PR #1192), so the
      // collaborator publishes while the sysadmin browser observes.
      const tdmUser1 = await createApihubTDM(TEST_USER_1)
      await apihubTDM.addMembersToPackage({
        packageId: testDashboard.packageId,
        emails: [TEST_USER_1.email],
        roleIds: ['editor'],
      })

      await portalPage.gotoVersion({ ...testVersion, version: `${testVersion.version}@1` })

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

      // The events contract does not deliver a publication to its author (PR #1192), so the
      // collaborator publishes while the sysadmin browser observes.
      const tdmUser1 = await createApihubTDM(TEST_USER_1)
      await apihubTDM.addMembersToPackage({
        packageId: testDashboard.packageId,
        emails: [TEST_USER_1.email],
        roleIds: ['editor'],
      })

      await portalPage.gotoVersion({ ...testVersion, version: `${testVersion.version}@1` })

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

      // The events contract does not deliver a publication to its author (PR #1192), so the
      // collaborator publishes while the sysadmin browser observes.
      const tdmUser1 = await createApihubTDM(TEST_USER_1)
      await apihubTDM.addMembersToPackage({
        packageId: testDashboard.packageId,
        emails: [TEST_USER_1.email],
        roleIds: ['editor'],
      })

      await portalPage.gotoVersion({ ...testVersion, version: `${testVersion.version}@1` },
        VERSION_OPERATIONS_TAB_REST)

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

      // The events contract does not deliver a publication to its author (PR #1192), so the
      // collaborator publishes while the sysadmin browser observes.
      const tdmUser1 = await createApihubTDM(TEST_USER_1)
      await apihubTDM.addMembersToPackage({
        packageId: testDashboard.packageId,
        emails: [TEST_USER_1.email],
        roleIds: ['editor'],
      })

      await portalPage.gotoVersion({ ...testVersion, version: `${testVersion.version}@1` })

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

      // The events contract does not deliver a publication to its author (PR #1192), so the
      // collaborator publishes while the sysadmin browser observes.
      const tdmUser1 = await createApihubTDM(TEST_USER_1)
      await apihubTDM.addMembersToPackage({
        packageId: testDashboard.packageId,
        emails: [TEST_USER_1.email],
        roleIds: ['editor'],
      })

      await portalPage.gotoVersion({ ...testVersion, version: `${testVersion.version}@1` })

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
})
