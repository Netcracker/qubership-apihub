import { test } from '@fixtures'
import { PortalPage } from '@portal/pages/PortalPage'
import { expect, expectText } from '@services/expect-decorator'
import { PK11 } from '@test-data/portal'

test.describe('16.1 My Profile navigation', () => {
  const PROFILE_TOKENS_PATH = '/portal/profile/personal-access-tokens'
  const DEFAULT_EXPIRATION = '180 days'

  test('P-PRF-1 Open My Profile from package page and return via Exit',
    async ({ sysadminPage: page }) => {
      const portalPage = new PortalPage(page)
      const { profilePage, versionPackagePage } = portalPage

      await portalPage.gotoPackage(PK11)
      await expect(versionPackagePage.toolbar.title).toHaveText(PK11.name)

      await test.step('Open My Profile from user menu', async () => {
        await portalPage.header.userMenu.click()
        await portalPage.header.userMenu.profileItm.click()
      })

      await test.step('Verify profile splat route, default form state, and table columns', async () => {
        await expect.soft(profilePage.personalAccessTokensTab).toBeVisible()
        await expect.soft(profilePage.cardTitle).toHaveText('Personal Access Tokens')
        await expect.soft(profilePage.exitBtn).toBeVisible()
        await expect.soft(profilePage.generateBtn).toBeVisible()
        await expect.soft(profilePage.nameTxtFld).toBeEmpty()
        await expect.soft(profilePage.expirationAc).toHaveValue(DEFAULT_EXPIRATION)
        await expect.soft(profilePage.nameColHeader).toBeVisible()
        await expect.soft(profilePage.expirationDateColHeader).toBeVisible()
        await expect.soft(profilePage.statusColHeader).toBeVisible()
        await expectText(portalPage.url()).toContain(PROFILE_TOKENS_PATH)
      })

      await test.step('Click Exit and verify return to originating package page', async () => {
        await profilePage.exitBtn.click()
        await expect(versionPackagePage.toolbar.title).toHaveText(PK11.name)
        await expectText(portalPage.url()).toContain(`/portal/packages/${PK11.packageId}/`)
      })
    })

  test('P-PRF-2 Open My Profile by direct URL and exit to Portal',
    async ({ sysadminPage: page }) => {
      const portalPage = new PortalPage(page)
      const { profilePage } = portalPage

      await portalPage.gotoProfile()

      await test.step('Verify direct profile splat route renders active tab', async () => {
        await expect(profilePage.personalAccessTokensTab).toBeVisible()
        await expect(profilePage.cardTitle).toHaveText('Personal Access Tokens')
        await expectText(portalPage.url()).toContain(PROFILE_TOKENS_PATH)
      })

      await test.step('Click Exit and verify fallback redirect to Portal', async () => {
        await profilePage.exitBtn.click()
        await expect(portalPage.sidebar.favoritesBtn).toBeVisible()
        await expectText(portalPage.url()).toContain('/portal/favorite')
      })
    })
})
