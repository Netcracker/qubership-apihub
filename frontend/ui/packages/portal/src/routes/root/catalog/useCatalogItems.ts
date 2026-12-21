import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { GROUP_KIND, type Package } from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import { getPackages } from '@netcracker/qubership-apihub-ui-shared/hooks/packages/usePackages'

import {
  type CatalogItemDto,
  type CatalogItemKind,
  CatalogItemKinds,
  type CatalogItemsDto,
} from '@portal/entities/libraries'
import { fetchAllPages } from '@portal/utils/pagination'
import { requestJsonWithError } from '@portal/utils/requestJsonWithError'
import { LIBRARIES_API_BASE_PATH } from '@portal/utils/requests'
export type LibrariesOptions = {
  parentPackageId?: Key
  textFilter?: string
  onlyFavorite?: boolean
  includeDescendants?: boolean
  lastReleaseVersionDetails?: boolean
}

export async function getCatalogItems(
  kind: CatalogItemKind,
  options: LibrariesOptions,
  groups: Package[],
  signal?: AbortSignal,
): Promise<CatalogItemDto[]> {
  const { parentPackageId } = options
  const parentIds = [...new Set([parentPackageId, ...groups.map(group => group.key)])]
  const results = await Promise.all(
    parentIds.map(parentId => getParentItems(kind, { ...options, parentPackageId: parentId }, signal)),
  )

  return results.flat().filter(item => item.kind === kind)
}

async function getParentItems(kind: CatalogItemKind, {
  parentPackageId,
  textFilter = '',
  onlyFavorite = false,
  lastReleaseVersionDetails = false,
}: LibrariesOptions, signal?: AbortSignal): Promise<CatalogItemDto[]> {
  const items = await fetchAllPages(async (page, limit) => {
    const query = new URLSearchParams({
      kind: kind,
      textFilter: textFilter,
      onlyFavorite: String(onlyFavorite),
      limit: String(limit),
      page: String(page),
    })
    if (kind === CatalogItemKinds.LIBRARY) {
      query.set('language', 'java')
    }
    if (parentPackageId) {
      query.set('parentPackageId', parentPackageId)
    }
    if (lastReleaseVersionDetails) {
      query.set('lastReleaseVersionDetails', 'true')
    }
    const result = await requestJsonWithError<CatalogItemsDto>(
      `/catalog?${query}`,
      { method: 'GET' },
      { basePath: LIBRARIES_API_BASE_PATH },
      signal,
    )
    return result.items
  }, signal)
  return items
}

export async function getDescendantGroups(parentPackageId: Key, signal?: AbortSignal): Promise<Package[]> {
  return fetchAllPages((page, limit) =>
    getPackages(
      GROUP_KIND,
      limit,
      false,
      page,
      parentPackageId,
      true,
      '',
      false,
      false,
      '',
      true,
      signal,
    ), signal)
}
