import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'

import type { Package } from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import { useLibrariesBackendEnabled } from '@netcracker/qubership-apihub-ui-shared/features/system-extensions/useSystemExtensions'

import {
  type CatalogItemDto,
  CatalogItemKinds,
  type LibraryCatalogItem,
  toLibraryCatalogItems,
} from '@portal/entities/libraries'
import { DEFAULT_PAGE_SIZE } from '@portal/utils/pagination'

import { getCatalogItems, getCatalogPage, getDescendantGroups, type LibrariesOptions } from './catalog/useCatalogItems'
import { PACKAGES_QUERY_KEY } from './usePackages'

const LIBRARIES_QUERY_KEY = 'libraries'
const EMPTY_LIBRARIES: LibraryCatalogItem[] = []
const EMPTY_DASHBOARDS: readonly CatalogItemDto[] = []
const EMPTY_GROUPS: Package[] = []

type LibrariesResult = {
  libraries: LibraryCatalogItem[]
}

type InvalidateLibraries = () => Promise<void>

type UseLibrariesOptions = LibrariesOptions & {
  enabled?: boolean
}

export function useLibraries({ enabled: isEnabledByCaller = true, limit, ...options }: UseLibrariesOptions & { limit?: number }): {
  libraries: LibraryCatalogItem[]
  dashboards: readonly CatalogItemDto[]
  isLoading: boolean
  error: Error | null
} {
  const enabled = useLibrariesBackendEnabled() && isEnabledByCaller && (!!options.parentPackageId || !!options.onlyFavorite)
  const dashboardsQuery = useQuery<CatalogItemDto[], Error>({
    queryKey: [LIBRARIES_QUERY_KEY, 'list', CatalogItemKinds.DASHBOARD, options, limit],
    queryFn: async ({ signal }) => (
      limit === undefined
        ? getCatalogItems(CatalogItemKinds.DASHBOARD, options, signal)
        : (await getCatalogPage(CatalogItemKinds.DASHBOARD, options, 0, limit, signal))
          .filter(item => item.kind === CatalogItemKinds.DASHBOARD)
    ),
    enabled: enabled,
  })
  const librariesQuery = useQuery<LibrariesResult, Error>({
    queryKey: [LIBRARIES_QUERY_KEY, 'list', CatalogItemKinds.LIBRARY, options, limit],
    queryFn: async ({ signal }) => {
      const items = limit === undefined
        ? await getCatalogItems(CatalogItemKinds.LIBRARY, options, signal)
        : await getCatalogPage(CatalogItemKinds.LIBRARY, options, 0, limit, signal)
      return { libraries: toLibraryCatalogItems(items) }
    },
    enabled: enabled,
  })
  return {
    libraries: librariesQuery.data?.libraries ?? EMPTY_LIBRARIES,
    dashboards: dashboardsQuery.data ?? EMPTY_DASHBOARDS,
    isLoading: librariesQuery.isInitialLoading || dashboardsQuery.isInitialLoading,
    error: librariesQuery.error ?? dashboardsQuery.error,
  }
}

type PagedLibrariesResult = LibrariesResult & {
  dashboards: readonly CatalogItemDto[]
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
  const canLoad = enabled && (!!parentPackageId || !!onlyFavorite)
  const { data: groups = EMPTY_GROUPS, error: groupsError } = useQuery<
    Package[],
    Error
  >({
    queryKey: [PACKAGES_QUERY_KEY, 'library-descendants', parentPackageId],
    queryFn: ({ signal }) => getDescendantGroups(parentPackageId!, signal),
    enabled: enabled && !!withDescendants,
  })
  const dashboardsQuery = useInfiniteQuery<CatalogItemDto[], Error>({
    queryKey: [LIBRARIES_QUERY_KEY, 'paged', CatalogItemKinds.DASHBOARD, options],
    queryFn: ({ pageParam = 0, signal }) =>
      getCatalogPage(CatalogItemKinds.DASHBOARD, options, pageParam, DEFAULT_PAGE_SIZE, signal),
    getNextPageParam: (lastPage, pages) => (lastPage.length === DEFAULT_PAGE_SIZE ? pages.length : undefined),
    enabled: canLoad,
  })
  const librariesQuery = useInfiniteQuery<CatalogItemDto[], Error>({
    queryKey: [LIBRARIES_QUERY_KEY, 'paged', CatalogItemKinds.LIBRARY, options],
    queryFn: ({ pageParam = 0, signal }) =>
      getCatalogPage(CatalogItemKinds.LIBRARY, options, pageParam, DEFAULT_PAGE_SIZE, signal),
    getNextPageParam: (lastPage, pages) => (lastPage.length === DEFAULT_PAGE_SIZE ? pages.length : undefined),
    enabled: canLoad,
  })
  const libraries = useMemo(
    () => (librariesQuery.data ? toLibraryCatalogItems(librariesQuery.data.pages.flat()) : EMPTY_LIBRARIES),
    [librariesQuery.data],
  )
  const dashboards = useMemo(
    () => (dashboardsQuery.data
      ? dashboardsQuery.data.pages.flat().filter(item => item.kind === CatalogItemKinds.DASHBOARD)
      : EMPTY_DASHBOARDS),
    [dashboardsQuery.data],
  )
  const { fetchNextPage: fetchNextLibraries, refetch: refetchLibraries } = librariesQuery
  const { fetchNextPage: fetchNextDashboards, refetch: refetchDashboards } = dashboardsQuery
  const hasNextLibraries = !!librariesQuery.hasNextPage
  const hasNextDashboards = !!dashboardsQuery.hasNextPage
  const loadNextPage = useCallback(() => {
    if (hasNextLibraries) {
      void fetchNextLibraries({ cancelRefetch: false })
    }
    if (hasNextDashboards) {
      void fetchNextDashboards({ cancelRefetch: false })
    }
  }, [fetchNextLibraries, fetchNextDashboards, hasNextLibraries, hasNextDashboards])
  const refetch = useCallback(() => {
    void refetchLibraries()
    void refetchDashboards()
  }, [refetchLibraries, refetchDashboards])

  return {
    libraries: libraries,
    dashboards: dashboards,
    groups: withDescendants ? groups : EMPTY_GROUPS,
    isLoading: librariesQuery.isInitialLoading || dashboardsQuery.isInitialLoading,
    error: librariesQuery.error ?? dashboardsQuery.error,
    groupsError: enabled && withDescendants ? groupsError : null,
    hasNextPage: enabled && (hasNextLibraries || hasNextDashboards),
    isFetching: librariesQuery.isFetching || dashboardsQuery.isFetching,
    fetchNextPage: loadNextPage,
    refetch: refetch,
  }
}

export function useInvalidateLibraries(): InvalidateLibraries {
  const queryClient = useQueryClient()
  return useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: [LIBRARIES_QUERY_KEY] })
    queryClient.removeQueries({ queryKey: [LIBRARIES_QUERY_KEY], type: 'inactive' })
  }, [queryClient])
}
