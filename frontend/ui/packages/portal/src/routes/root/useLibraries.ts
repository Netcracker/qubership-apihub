import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { GROUP_KIND, type Package, type PackagesDto } from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import { toPackages } from '@netcracker/qubership-apihub-ui-shared/hooks/packages/usePackages'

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
const CATALOG_PAGE_SIZE = 100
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
  groupsError: Error | null
  hasNextPage: boolean
  isFetching: boolean
  fetchNextPage: () => void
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
  const { data: groups = EMPTY_GROUPS, error: groupsError } = useQuery<
    Package[],
    Error
  >({
    queryKey: [PACKAGES_QUERY_KEY, 'library-descendants', parentPackageId],
    queryFn: ({ signal }) => getDescendantGroups(parentPackageId!, signal),
    enabled: enabled && withDescendants,
  })
  const options = {
    parentPackageId: parentPackageId,
    includeDescendants: withDescendants,
    onlyFavorite: onlyFavorite,
    textFilter: textFilter,
    lastReleaseVersionDetails: lastReleaseVersionDetails,
  }
  const { data, isInitialLoading, error } = useQuery<LibrariesResult, Error>({
    queryKey: [LIBRARIES_QUERY_KEY, 'complete', options],
    queryFn: async ({ signal }) => {
      const items = await fetchAllPages((page, limit) => getCatalogPage(options, page, limit, signal), signal)
      return { libraries: toLibraryCatalogItems(items) }
    },
    enabled: enabled && !withDescendants && (!!parentPackageId || onlyFavorite),
  })
  const descendantQuery = useInfiniteQuery<CatalogItemsDto['items'], Error>({
    queryKey: [LIBRARIES_QUERY_KEY, 'paged', options],
    queryFn: ({ pageParam = 0, signal }) => getCatalogPage(options, pageParam, CATALOG_PAGE_SIZE, signal),
    getNextPageParam: (lastPage, pages) => (lastPage.length === CATALOG_PAGE_SIZE ? pages.length : undefined),
    enabled: enabled && withDescendants,
  })
  const descendantLibraries = useMemo(
    () => (descendantQuery.data ? toLibraryCatalogItems(descendantQuery.data.pages.flat()) : EMPTY_LIBRARIES),
    [descendantQuery.data],
  )
  const { fetchNextPage } = descendantQuery
  const loadNextPage = useCallback(() => {
    void fetchNextPage({ cancelRefetch: false })
  }, [fetchNextPage])

  return {
    libraries: withDescendants ? descendantLibraries : data?.libraries ?? EMPTY_LIBRARIES,
    groups: withDescendants ? groups : EMPTY_GROUPS,
    isLoading: withDescendants ? descendantQuery.isInitialLoading : isInitialLoading,
    error: withDescendants ? descendantQuery.error : error,
    groupsError: enabled && withDescendants ? groupsError : null,
    hasNextPage: enabled && withDescendants && !!descendantQuery.hasNextPage,
    isFetching: withDescendants && descendantQuery.isFetching,
    fetchNextPage: loadNextPage,
  }
}

export function useInvalidateLibraries(): InvalidateLibraries {
  const queryClient = useQueryClient()
  return useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: [LIBRARIES_QUERY_KEY] })
    queryClient.removeQueries({ queryKey: [LIBRARIES_QUERY_KEY], type: 'inactive' })
  }, [queryClient])
}

async function getCatalogPage({
  parentPackageId,
  includeDescendants = false,
  textFilter = '',
  onlyFavorite = false,
  lastReleaseVersionDetails = false,
}: LibrariesOptions, page: number, limit: number, signal?: AbortSignal): Promise<CatalogItemsDto['items']> {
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
    if (includeDescendants) {
      query.set('showAllDescendants', 'true')
    }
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
}

async function getDescendantGroups(parentPackageId: Key, signal?: AbortSignal): Promise<Package[]> {
  return fetchAllPages(async (page, limit) => {
    const query = new URLSearchParams({
      kind: GROUP_KIND,
      limit: String(limit),
      page: String(page),
      parentId: parentPackageId,
      showParents: 'true',
      showAllDescendants: 'true',
    })
    const result = await requestJsonWithError<PackagesDto>(`/packages?${query}`, { method: 'GET' }, {}, signal)
    return toPackages(result)
  }, signal)
}
