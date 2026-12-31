import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { GROUP_KIND, type Package, type PackagesDto } from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import { toPackages } from '@netcracker/qubership-apihub-ui-shared/hooks/packages/usePackages'
import { useLibrariesBackendEnabled } from '@netcracker/qubership-apihub-ui-shared/features/system-extensions/useSystemExtensions'

import {
  CatalogItemKinds,
  type CatalogItemsDto,
  type LibraryCatalogItem,
  LibraryLanguages,
  toLibraryCatalogItems,
} from '@portal/entities/libraries'
import { DEFAULT_PAGE_SIZE, fetchAllPages } from '@portal/utils/pagination'
import { LIBRARIES_API_BASE_PATH, portalRequestJson } from '@portal/utils/requests'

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

type LibraryListResult = LibrariesResult & {
  isLoading: boolean
  error: Error | null
  refetch: () => void
}

export function useLibraries(
  { enabled = true, limit, ...options }: UseLibrariesOptions & { limit?: number },
): LibraryListResult {
  const isLibrariesEnabled = useLibrariesBackendEnabled()
  const { data, isInitialLoading, error, refetch } = useQuery<LibrariesResult, Error>({
    queryKey: [LIBRARIES_QUERY_KEY, 'list', options, limit],
    queryFn: async ({ signal }) => {
      const items = limit === undefined
        ? await fetchAllPages((page, size) => getCatalogPage(options, page, size, signal), signal)
        : await getCatalogPage(options, 0, limit, signal)
      return { libraries: toLibraryCatalogItems(items) }
    },
    enabled: isLibrariesEnabled && enabled && (!!options.parentPackageId || !!options.onlyFavorite),
  })
  const refresh = useCallback(() => {
    void refetch()
  }, [refetch])
  return { libraries: data?.libraries ?? EMPTY_LIBRARIES, isLoading: isInitialLoading, error: error, refetch: refresh }
}

type PagedLibrariesResult = LibrariesResult & {
  groups: Package[]
  isLoading: boolean
  error: Error | null
  groupsError: Error | null
  hasNextPage: boolean
  isFetching: boolean
  fetchNextPage: () => void
  refetch: () => void
}

export function usePagedLibraries({ enabled: isEnabledByCaller = true, ...options }: UseLibrariesOptions): PagedLibrariesResult {
  const enabled = useLibrariesBackendEnabled() && isEnabledByCaller
  const { parentPackageId, includeDescendants, onlyFavorite } = options
  const withDescendants = !!parentPackageId && includeDescendants
  const { data: groups = EMPTY_GROUPS, error: groupsError } = useQuery<
    Package[],
    Error
  >({
    queryKey: [PACKAGES_QUERY_KEY, 'library-descendants', parentPackageId],
    queryFn: ({ signal }) => getDescendantGroups(parentPackageId!, signal),
    enabled: enabled && !!withDescendants,
  })
  const catalogQuery = useInfiniteQuery<CatalogItemsDto['items'], Error>({
    queryKey: [LIBRARIES_QUERY_KEY, 'paged', options],
    queryFn: ({ pageParam = 0, signal }) => getCatalogPage(options, pageParam, DEFAULT_PAGE_SIZE, signal),
    getNextPageParam: (lastPage, pages) => (lastPage.length === DEFAULT_PAGE_SIZE ? pages.length : undefined),
    enabled: enabled && (!!parentPackageId || !!onlyFavorite),
  })
  const libraries = useMemo(
    () => (catalogQuery.data ? toLibraryCatalogItems(catalogQuery.data.pages.flat()) : EMPTY_LIBRARIES),
    [catalogQuery.data],
  )
  const { fetchNextPage, refetch } = catalogQuery
  const loadNextPage = useCallback(() => {
    void fetchNextPage({ cancelRefetch: false })
  }, [fetchNextPage])

  return {
    libraries: libraries,
    groups: withDescendants ? groups : EMPTY_GROUPS,
    isLoading: catalogQuery.isInitialLoading,
    error: catalogQuery.error,
    groupsError: enabled && withDescendants ? groupsError : null,
    hasNextPage: enabled && !!catalogQuery.hasNextPage,
    isFetching: catalogQuery.isFetching,
    fetchNextPage: loadNextPage,
    refetch: () => { void refetch() },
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
    language: LibraryLanguages.JAVA,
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
  const result = await portalRequestJson<CatalogItemsDto>(
    `/catalog?${query}`,
    { method: 'GET' },
    { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true },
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
    const result = await portalRequestJson<PackagesDto>(`/packages?${query}`, { method: 'GET' }, { suppressGlobalError: true }, signal)
    return toPackages(result)
  }, signal)
}
