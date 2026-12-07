import path from 'node:path'
import { registerVersionFiles, test } from '@fixtures'
import {
  type GetOperationWithMetaParams,
  VERSION_DEPRECATED_TAB_GQL,
  VERSION_OPERATIONS_TAB_GQL,
} from '@portal/entities'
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
  const OP_PRODUCT: GetOperationWithMetaParams = {
    type: 'query',
    method: 'product',
  }

  test.beforeAll(async ({ apihubTDM }) => {
    test.setTimeout(HOOK_PUBLISH_TIMEOUT)
    await apihubTDM.createPackage(PKG_FEDERATION_N)
    await apihubTDM.publishVersionIfMissing(V_FEDERATION_N)
  })

  test.beforeEach(({ usedResources }) => {
    registerVersionFiles(usedResources, V_FEDERATION_N)
  })

  test('P-BUG-1229 Publish federation SDL and verify schema preview and operations', {
    tag: '@smoke',
    annotation: { type: 'URL', description: 'https://github.com/Netcracker/qubership-apihub/issues/1229' },
  }, async ({ sysadminPage: page }) => {
    const portalPage = new PortalPage(page)
    const { configureVersionTab, contractsTab, deprecatedTab } = portalPage.versionPackagePage
    const preview = configureVersionTab.apiSpecPopup

    await portalPage.gotoVersionEditing(V_FEDERATION_N)
    await configureVersionTab.getFileRow(FILE_FEDERATION.name).fileBtn.click()

    await test.step('Verify Schema preview displays the federation SDL', async () => {
      await expect(preview.rawView).toContainText('@shareable')
    })

    await preview.introspectionBtn.click()

    await test.step('Verify Introspection preview builds schema introspection', async () => {
      await expect(preview.rawView).toContainText('"__schema"')
    })

    await preview.schemaBtn.click()

    await test.step('Verify switching back to Schema preview restores the SDL', async () => {
      await expect(preview.rawView).toContainText('@shareable')
    })

    await portalPage.gotoVersion(V_FEDERATION_N, VERSION_OPERATIONS_TAB_GQL)

    await test.step('Verify published GraphQL operation is listed', async () => {
      await expect(contractsTab.table.getOperationRow(OP_PRODUCT)).toBeVisible()
    })

    await portalPage.gotoVersion(V_FEDERATION_N, VERSION_DEPRECATED_TAB_GQL)

    await test.step('Verify deprecated field alongside @shareable is indexed', async () => {
      await expect(deprecatedTab.table.getOperationRow(OP_PRODUCT)).toBeVisible()
    })
  })
})
