import { useInfiniteQuery, type UseInfiniteQueryResult, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo, useRef } from 'react'

import type { Package } from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import { useLibrariesBackendEnabled } from '@netcracker/qubership-apihub-ui-shared/features/system-extensions/useSystemExtensions'

import {
  type CatalogItemDto,
  type CatalogItemKind,
  CatalogItemKinds,
  type LibraryCatalogItem,
  toLibraryCatalogItems,
} from '@portal/entities/libraries'
import { DEFAULT_PAGE_SIZE } from '@portal/utils/pagination'

import { invalidateCatalogQueries } from './catalog/invalidateCatalogQueries'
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
  includeDashboards?: boolean
}

type LibraryListResult = LibrariesResult & {
  dashboards: readonly CatalogItemDto[]
  isLoading: boolean
  error: Error | null
  refetch: () => void
}

export function useLibraries(
  { enabled: isEnabledByCaller = true, includeDashboards = true, limit, ...options }: UseLibrariesOptions & {
    limit?: number
  },
): LibraryListResult {
  const enabled = useLibrariesBackendEnabled() && isEnabledByCaller &&
    (!!options.parentPackageId || !!options.onlyFavorite)
  const dashboardsQuery = useQuery<CatalogItemDto[], Error>({
    queryKey: [LIBRARIES_QUERY_KEY, 'list', CatalogItemKinds.DASHBOARD, options, limit],
    queryFn: async ({ signal }) => (
      limit === undefined
        ? getCatalogItems(CatalogItemKinds.DASHBOARD, options, signal)
        : (await getCatalogPage(CatalogItemKinds.DASHBOARD, options, 0, limit, signal))
          .filter(item => item.kind === CatalogItemKinds.DASHBOARD)
    ),
    enabled: enabled && includeDashboards,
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
  const { refetch: refetchLibraries } = librariesQuery
  const { refetch: refetchDashboards } = dashboardsQuery
  const refresh = useCallback(() => {
    void refetchLibraries()
    if (includeDashboards) {
      void refetchDashboards()
    }
  }, [includeDashboards, refetchLibraries, refetchDashboards])
  return {
    libraries: librariesQuery.data?.libraries ?? EMPTY_LIBRARIES,
    dashboards: includeDashboards ? dashboardsQuery.data ?? EMPTY_DASHBOARDS : EMPTY_DASHBOARDS,
    isLoading: librariesQuery.isInitialLoading || (includeDashboards && dashboardsQuery.isInitialLoading),
    error: librariesQuery.error ?? (includeDashboards ? dashboardsQuery.error : null),
    refetch: refresh,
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
  retry: () => void
}

type PagedCatalogItems = {
  query: UseInfiniteQueryResult<CatalogItemDto[], Error>
  loadNextPage: () => void
  retry: () => void
}

export function usePagedLibraries(
  { enabled: isEnabledByCaller = true, includeDashboards = true, ...options }: UseLibrariesOptions,
): PagedLibrariesResult {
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
  const {
    query: dashboardsQuery,
    loadNextPage: loadNextDashboards,
    retry: retryDashboards,
  } = usePagedCatalogItems(CatalogItemKinds.DASHBOARD, options, canLoad && includeDashboards)
  const {
    query: librariesQuery,
    loadNextPage: loadNextLibraries,
    retry: retryLibraries,
  } = usePagedCatalogItems(CatalogItemKinds.LIBRARY, options, canLoad)
  const libraries = useMemo(
    () => (librariesQuery.data ? toLibraryCatalogItems(librariesQuery.data.pages.flat()) : EMPTY_LIBRARIES),
    [librariesQuery.data],
  )
  const dashboards = useMemo(
    () => (includeDashboards && dashboardsQuery.data
      ? dashboardsQuery.data.pages.flat().filter(item => item.kind === CatalogItemKinds.DASHBOARD)
      : EMPTY_DASHBOARDS),
    [includeDashboards, dashboardsQuery.data],
  )
  const { refetch: refetchLibraries } = librariesQuery
  const { refetch: refetchDashboards } = dashboardsQuery
  const hasNextLibraries = !!librariesQuery.hasNextPage
  const hasNextDashboards = includeDashboards && !!dashboardsQuery.hasNextPage
  const loadNextPage = useCallback(() => {
    loadNextLibraries()
    loadNextDashboards()
  }, [loadNextLibraries, loadNextDashboards])
  const refetch = useCallback(() => {
    void refetchLibraries()
    if (includeDashboards) {
      void refetchDashboards()
    }
  }, [includeDashboards, refetchLibraries, refetchDashboards])
  const retry = useCallback(() => {
    retryLibraries()
    retryDashboards()
  }, [retryLibraries, retryDashboards])

  return {
    libraries: libraries,
    dashboards: dashboards,
    groups: withDescendants ? groups : EMPTY_GROUPS,
    isLoading: librariesQuery.isInitialLoading || (includeDashboards && dashboardsQuery.isInitialLoading),
    error: librariesQuery.error ?? (includeDashboards ? dashboardsQuery.error : null),
    groupsError: enabled && withDescendants ? groupsError : null,
    hasNextPage: enabled && (hasNextLibraries || hasNextDashboards),
    isFetching: librariesQuery.isFetching || (includeDashboards && dashboardsQuery.isFetching),
    fetchNextPage: loadNextPage,
    refetch: refetch,
    retry: retry,
  }
}

export function useInvalidateLibraries(): InvalidateLibraries {
  const queryClient = useQueryClient()
  return useCallback(
    () => invalidateCatalogQueries(queryClient, { queryKey: [LIBRARIES_QUERY_KEY] }),
    [queryClient],
  )
}

function usePagedCatalogItems(kind: CatalogItemKind, options: LibrariesOptions, enabled: boolean): PagedCatalogItems {
  const fetchingNextPage = useRef(false)
  const query = useInfiniteQuery<CatalogItemDto[], Error>({
    queryKey: [LIBRARIES_QUERY_KEY, 'paged', kind, options],
    queryFn: ({ pageParam = 0, signal }) => {
      if (pageParam === 0) {
        fetchingNextPage.current = false
      }
      return getCatalogPage(kind, options, pageParam, DEFAULT_PAGE_SIZE, signal)
    },
    getNextPageParam: (lastPage, pages) => (lastPage.length === DEFAULT_PAGE_SIZE ? pages.length : undefined),
    enabled: enabled,
  })
  const { error, fetchNextPage, hasNextPage, isFetching, refetch } = query
  const loadNextPage = useCallback(() => {
    if (enabled && hasNextPage && !isFetching) {
      fetchingNextPage.current = true
      void fetchNextPage({ cancelRefetch: false })
    }
  }, [enabled, fetchNextPage, hasNextPage, isFetching])
  const retry = useCallback(() => {
    if (!enabled || !error || isFetching) {
      return
    }
    if (fetchingNextPage.current && hasNextPage) {
      loadNextPage()
    } else {
      void refetch({ cancelRefetch: false })
    }
  }, [enabled, error, hasNextPage, isFetching, loadNextPage, refetch])
  return { query, loadNextPage, retry }
}
