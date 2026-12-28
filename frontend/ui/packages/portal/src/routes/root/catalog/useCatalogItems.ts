import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { GROUP_KIND, type Package, type PackagesDto } from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import { toPackages } from '@netcracker/qubership-apihub-ui-shared/hooks/packages/usePackages'

import {
  type CatalogItemDto,
  type CatalogItemKind,
  CatalogItemKinds,
  type CatalogItemsDto,
  LibraryLanguages,
} from '@portal/entities/libraries'
import { fetchAllPages } from '@portal/utils/pagination'
import { LIBRARIES_API_BASE_PATH, portalRequestJson } from '@portal/utils/requests'

export type LibrariesOptions = {
  parentPackageId?: Key
  textFilter?: string
  onlyFavorite?: boolean
  includeDescendants?: boolean
  lastReleaseVersionDetails?: boolean
}

export async function getCatalogPage(
  kind: CatalogItemKind,
  {
    parentPackageId,
    includeDescendants = false,
    textFilter = '',
    onlyFavorite = false,
    lastReleaseVersionDetails = false,
  }: LibrariesOptions,
  page: number,
  limit: number,
  signal?: AbortSignal,
): Promise<CatalogItemDto[]> {
  const query = new URLSearchParams({
    kind: kind,
    textFilter: textFilter,
    onlyFavorite: String(onlyFavorite),
    limit: String(limit),
    page: String(page),
  })
  if (kind === CatalogItemKinds.LIBRARY) {
    query.set('language', LibraryLanguages.JAVA)
  }
  if (parentPackageId) {
    query.set('parentPackageId', parentPackageId)
    if (includeDescendants) {
      query.set('showAllDescendants', 'true')
    }
  }
  if (lastReleaseVersionDetails) {
    query.set('lastReleaseVersionDetails', 'true')
  }
  const result = await portalRequestJson<CatalogItemsDto>(
    `/catalog?${query}`,
    { method: 'GET' },
    { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true },
    signal,
  )
  return [...result.items]
}

export async function getCatalogItems(
  kind: CatalogItemKind,
  options: LibrariesOptions,
  signal?: AbortSignal,
): Promise<CatalogItemDto[]> {
  const items = await fetchAllPages((page, limit) => getCatalogPage(kind, options, page, limit, signal), signal)
  return items.filter(item => item.kind === kind)
}

export async function getDescendantGroups(parentPackageId: Key, signal?: AbortSignal): Promise<Package[]> {
  return fetchAllPages(async (page, limit) => {
    const query = new URLSearchParams({
      kind: GROUP_KIND,
      limit: String(limit),
      page: String(page),
      parentId: parentPackageId,
      showParents: 'true',
      showAllDescendants: 'true',
    })
    const result = await portalRequestJson<PackagesDto>(
      `/packages?${query}`,
      { method: 'GET' },
      { suppressGlobalError: true },
      signal,
    )
    return toPackages(result)
  }, signal)
}
