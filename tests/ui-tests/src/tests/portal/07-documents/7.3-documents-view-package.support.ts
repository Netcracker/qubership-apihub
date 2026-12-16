/* eslint-disable ui-testing/no-browser-commands-in-tests */
import { test } from '@fixtures'
import type { Page } from '@playwright/test'
import type { Version } from '@test-data/props'

type SidebarDocument = {
  fileId: string
  slug: string
  filename: string
  title: string
}

const EXTRA_DOCUMENT_COUNT = 30

export const mockUnsortedDocumentOperations = async (
  page: Page,
  { pkg, version }: Version,
  slug: string,
): Promise<void> => {
  const versionPath = `/api/v3/packages/${encodeURIComponent(pkg.packageId)}/versions/${encodeURIComponent(version)}`
  await page.route(`**${versionPath}*/documents/${encodeURIComponent(slug)}`, async route => {
    const response = await route.fetch()
    if (!response.ok()) {
      await route.fulfill({ response })
      return
    }

    const document = await response.json()
    const operations = [
      { path: '/a-users', title: 'Get users', tags: ['user'] },
      { path: '/b-pets', title: 'Find pets', tags: ['pet'] },
      { path: '/c-stores', title: 'Find stores', tags: ['store'] },
      { path: '/d-admins', title: 'Get admins', tags: ['admin'] },
      { path: '/e-health', title: 'Check health', tags: [] },
    ].map(operation => ({
      ...operation,
      operationId: `${operation.path.slice(1)}-get`,
      apiType: 'rest',
      method: 'get',
      apiAudience: 'unknown',
      apiKind: 'bwc',
    }))
    const json = { ...document, operations }
    await route.fulfill({ response, json })
  })
}

export const mockLongDocumentList = async (
  page: Page,
  { pkg, version }: Version,
  targetSlug: string,
): Promise<void> => {
  await test.step('Add rows to the document sidebar response', async () => {
    const versionPath = `/api/v2/packages/${encodeURIComponent(pkg.packageId)}/versions/${encodeURIComponent(version)}`
    await page.route(`**${versionPath}*/documents?**`, async route => {
      const response = await route.fetch()
      if (!response.ok()) {
        await route.fulfill({ response })
        return
      }

      const list: { documents: SidebarDocument[] } = await response.json()
      const target = list.documents.find(document => document.slug === targetSlug)
      if (!target) {
        throw new Error(`Document ${targetSlug} is missing from the sidebar response`)
      }

      // Sort the extra rows between the initial Petstore 2.0 and target Petstore 3.0 documents.
      const extraDocuments = Array.from({ length: EXTRA_DOCUMENT_COUNT }, (_, index) => {
        const slug = `sidebar-extra-${index + 1}`
        return {
          ...target,
          fileId: `${slug}.yaml`,
          slug: slug,
          filename: `${slug}.yaml`,
          title: `ATUI Petstore 2.5 Sample ${index + 1}`,
        }
      })
      await route.fulfill({ json: { ...list, documents: [...list.documents, ...extraDocuments] } })
    })
  })
}
