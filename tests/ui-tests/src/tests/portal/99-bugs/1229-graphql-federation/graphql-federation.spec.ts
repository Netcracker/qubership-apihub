import path from 'node:path'
import { registerVersionFiles, test } from '@fixtures'
import { PortalPage } from '@portal/pages/PortalPage'
import { expect } from '@services/expect-decorator'
import { ROOT_RESOURCES, TestFile } from '@shared/entities'
import { VAR_GR } from '@test-data/portal/groups'
import { Package, type Version } from '@test-data/props'
import { HOOK_PUBLISH_TIMEOUT } from '@test-setup'

test.describe('Linked GraphQL federation directives', () => {
  const FILE_FEDERATION = new TestFile(path.join(ROOT_RESOURCES, 'portal', 'graphql', 'federation.graphql'))
  const PKG_FEDERATION_N = new Package({ name: 'GraphQL-Federation', alias: 'GQLFED', parent: VAR_GR })
  const V_FEDERATION_N: Version = {
    pkg: PKG_FEDERATION_N,
    version: '1.0.0',
    status: 'release',
    files: [{ file: FILE_FEDERATION }],
  }

  test.beforeAll(async ({ apihubTDM }) => {
    test.setTimeout(HOOK_PUBLISH_TIMEOUT)
    await apihubTDM.createPackage(PKG_FEDERATION_N)
    await apihubTDM.publishVersionIfMissing(V_FEDERATION_N)
  })

  test('P-BUG-1229 Publish federation SDL and switch specification preview modes', {
    tag: '@smoke',
    annotation: { type: 'URL', description: 'https://github.com/Netcracker/qubership-apihub/issues/1229' },
  }, async ({ sysadminPage: page, usedResources }) => {
    registerVersionFiles(usedResources, V_FEDERATION_N)
    const portalPage = new PortalPage(page)
    const { configureVersionTab } = portalPage.versionPackagePage
    const preview = configureVersionTab.apiSpecPopup

    await portalPage.gotoVersionEditing(V_FEDERATION_N)
    await configureVersionTab.getFileRow(FILE_FEDERATION.name).fileBtn.click()
    await preview.openGraphqlExplorer()
    await expect(preview.getGraphqlField('product')).toBeVisible()

    await preview.introspectionBtn.click()
    await expect(preview.rawView).toContainText('"__schema"')

    await preview.schemaBtn.click()
    await expect(preview.rawView).toContainText('@shareable')

    await preview.docBtn.click()
    await preview.openGraphqlExplorer()
    await expect(preview.getGraphqlField('product')).toBeVisible()
  })
})
