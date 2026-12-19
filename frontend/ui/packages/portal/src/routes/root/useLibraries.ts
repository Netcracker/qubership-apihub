import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { GROUP_KIND, type Package } from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import { getPackages } from '@netcracker/qubership-apihub-ui-shared/hooks/packages/usePackages'

import {
  CatalogItemKinds,
  type CatalogItemsDto,
  type LibraryCatalogItem,
  toLibraryCatalogItems,
} from '@portal/entities/libraries'
import { fetchAllPages } from '@portal/utils/pagination'
import { requestJsonWithError } from '@portal/utils/requestJsonWithError'
import { LIBRARIES_API_BASE_PATH } from '@portal/utils/requests'
import { useLibrariesEnabled } from './useLibrariesEnabled'
import { PACKAGES_QUERY_KEY } from './usePackages'

const LIBRARIES_QUERY_KEY = 'libraries'
const EMPTY_LIBRARIES: LibraryCatalogItem[] = []
const EMPTY_GROUPS: Package[] = []

type LibrariesOptions = {
  parentPackageId?: Key
  textFilter?: string
  onlyFavorite?: boolean
  includeDescendants?: boolean
  lastReleaseVersionDetails?: boolean
}

type LibrariesResult = {
  libraries: LibraryCatalogItem[]
}

type InvalidateLibraries = () => Promise<void>

type UseLibrariesOptions = LibrariesOptions & {
  enabled?: boolean
}

type LibrariesQueryResult = LibrariesResult & {
  groups: Package[]
  isLoading: boolean
  error: Error | null
}

export function useLibraries({
  parentPackageId,
  includeDescendants = false,
  onlyFavorite = false,
  textFilter = '',
  lastReleaseVersionDetails = false,
  enabled: isEnabledByCaller = true,
}: UseLibrariesOptions): LibrariesQueryResult {
  const enabled = useLibrariesEnabled() && isEnabledByCaller
  const withDescendants = !!parentPackageId && includeDescendants
  const { data: groups = EMPTY_GROUPS, isInitialLoading: areGroupsLoading, error: groupsError } = useQuery<
    Package[],
    Error
  >({
    queryKey: [PACKAGES_QUERY_KEY, 'library-descendants', parentPackageId],
    queryFn: ({ signal }) => getDescendantGroups(parentPackageId!, signal),
    enabled: enabled && withDescendants,
  })
  const groupKeys = useMemo(() => groups.map(group => group.key), [groups])
  const { data, isInitialLoading, error } = useQuery<LibrariesResult, Error>({
    queryKey: [
      LIBRARIES_QUERY_KEY,
      parentPackageId,
      includeDescendants,
      onlyFavorite,
      textFilter,
      lastReleaseVersionDetails,
      withDescendants ? groupKeys : undefined,
    ],
    queryFn: ({ signal }) =>
      getLibraries(
        {
          parentPackageId: parentPackageId,
          includeDescendants: includeDescendants,
          onlyFavorite: onlyFavorite,
          textFilter: textFilter,
          lastReleaseVersionDetails: lastReleaseVersionDetails,
        },
        withDescendants ? groups : EMPTY_GROUPS,
        signal,
      ),
    enabled: enabled && (!!parentPackageId || onlyFavorite) &&
      (!withDescendants || (!areGroupsLoading && !groupsError)),
  })

  return {
    libraries: data?.libraries ?? EMPTY_LIBRARIES,
    groups: withDescendants ? groups : EMPTY_GROUPS,
    isLoading: (withDescendants && areGroupsLoading) || isInitialLoading,
    error: withDescendants ? groupsError ?? error : error,
  }
}

export function useInvalidateLibraries(): InvalidateLibraries {
  const queryClient = useQueryClient()
  return useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: [LIBRARIES_QUERY_KEY] })
    queryClient.removeQueries({ queryKey: [LIBRARIES_QUERY_KEY], type: 'inactive' })
  }, [queryClient])
}

async function getLibraries(
  options: LibrariesOptions,
  groups: Package[],
  signal?: AbortSignal,
): Promise<LibrariesResult> {
  const { parentPackageId } = options
  const parentIds = [...new Set([parentPackageId, ...groups.map(group => group.key)])]
  const results = await Promise.all(
    parentIds.map(parentId => getParentLibraries({ ...options, parentPackageId: parentId }, signal)),
  )

  return { libraries: results.flat() }
}

async function getParentLibraries({
  parentPackageId,
  textFilter = '',
  onlyFavorite = false,
  lastReleaseVersionDetails = false,
}: LibrariesOptions, signal?: AbortSignal): Promise<LibraryCatalogItem[]> {
  const items = await fetchAllPages(async (page, limit) => {
    const query = new URLSearchParams({
      kind: CatalogItemKinds.LIBRARY,
      language: 'java',
      textFilter: textFilter,
      onlyFavorite: String(onlyFavorite),
      limit: String(limit),
      page: String(page),
    })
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
  return toLibraryCatalogItems(items)
}

async function getDescendantGroups(parentPackageId: Key, signal?: AbortSignal): Promise<Package[]> {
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
