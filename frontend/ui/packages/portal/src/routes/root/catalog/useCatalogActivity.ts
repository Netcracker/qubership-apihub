import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { optionalSearchParams } from '@netcracker/qubership-apihub-ui-shared/utils/search-params'

import type {
  CatalogActivityHistoryDto,
  CatalogActivityItemDto,
  LibraryActivityType,
} from '@portal/entities/libraryActivities'
import { useLibraryNextPageError } from '@portal/routes/root/LibraryPage/useLibraryNextPageError'
import { DEFAULT_PAGE_SIZE } from '@portal/utils/pagination'
import { LIBRARIES_API_BASE_PATH, portalRequestJson } from '@portal/utils/requests'

import { catalogActivityQueryKey } from './catalogQueryKeys'
import { invalidateCatalogQueries } from './invalidateCatalogQueries'

export type CatalogActivityOptions = {
  catalogItemId: Key | undefined
  textFilter?: string
  types?: ReadonlyArray<LibraryActivityType>
  limit?: number
  enabled: boolean
}

type CatalogActivityResult = {
  activities: ReadonlyArray<CatalogActivityItemDto>
  isLoading: boolean
  isFetching: boolean
  isFetchingNextPage: boolean
  isFetchNextPageError: boolean
  hasNextPage: boolean | undefined
  fetchNextPage: () => void
  refetch: () => void
  error: Error | null
}

type InvalidateCatalogActivity = (catalogItemId: Key) => Promise<void>

export function useCatalogActivity(options: CatalogActivityOptions): CatalogActivityResult {
  const { catalogItemId, textFilter = '', types = [], limit = DEFAULT_PAGE_SIZE, enabled } = options
  const queryKey = [...catalogActivityQueryKey(catalogItemId ?? ''), textFilter, types.join(','), limit]
  const {
    data,
    isInitialLoading,
    isFetching,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    refetch,
    error,
  } = useInfiniteQuery<CatalogActivityHistoryDto, Error>({
    queryKey: queryKey,
    queryFn: ({ pageParam = 0, signal }) =>
      fetchCatalogActivity({ ...options, catalogItemId: catalogItemId!, limit: limit, page: pageParam }, signal),
    getNextPageParam: (lastPage, allPages) => (lastPage.events.length === limit ? allPages.length : undefined),
    enabled: !!catalogItemId && enabled,
    cacheTime: 1000,
    refetchOnMount: true,
  })

  const activities = useMemo(() => data?.pages.flatMap(page => page.events) ?? [], [data])
  const isFetchNextPageError = useLibraryNextPageError(queryKey, error)
  const loadNextPage = useCallback(() => {
    void fetchNextPage({ cancelRefetch: false })
  }, [fetchNextPage])
  const refresh = useCallback(() => {
    void refetch()
  }, [refetch])
  return {
    activities: activities,
    isLoading: isInitialLoading,
    isFetching: isFetching,
    isFetchingNextPage: isFetchingNextPage,
    isFetchNextPageError: isFetchNextPageError,
    hasNextPage: hasNextPage,
    fetchNextPage: loadNextPage,
    refetch: refresh,
    error: error,
  }
}

export function useInvalidateCatalogActivity(): InvalidateCatalogActivity {
  const queryClient = useQueryClient()
  return useCallback(
    catalogItemId => invalidateCatalogQueries(queryClient, { queryKey: catalogActivityQueryKey(catalogItemId) }),
    [queryClient],
  )
}

async function fetchCatalogActivity(
  options: CatalogActivityOptions & { catalogItemId: Key; limit: number; page: number },
  signal?: AbortSignal,
): Promise<CatalogActivityHistoryDto> {
  const searchParams = optionalSearchParams({
    textFilter: { value: options.textFilter ?? '' },
    types: { value: options.types },
    limit: { value: options.limit },
    page: { value: options.page },
  })
  return portalRequestJson<CatalogActivityHistoryDto>(
    `/catalog/${encodeURIComponent(options.catalogItemId)}/activity?${searchParams}`,
    { method: 'GET' },
    { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true },
    signal,
  )
}
