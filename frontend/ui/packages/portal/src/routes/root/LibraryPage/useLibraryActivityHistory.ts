import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { optionalSearchParams } from '@netcracker/qubership-apihub-ui-shared/utils/search-params'

import { DEFAULT_PAGE_SIZE } from '@portal/utils/pagination'
import { libraryQueryKey } from '@portal/routes/root/LibraryPage/libraryQueryKeys'
import { useLibraryNextPageError } from '@portal/routes/root/LibraryPage/useLibraryNextPageError'
import type {
  CatalogActivityHistoryDto,
  CatalogActivityItemDto,
  LibraryActivityType,
} from '@portal/entities/libraryActivities'
import { LIBRARIES_API_BASE_PATH, portalRequestJson } from '@portal/utils/requests'

type LibraryActivityHistoryOptions = {
  libraryId: Key | undefined
  textFilter?: string
  types?: ReadonlyArray<LibraryActivityType>
  limit?: number
  enabled: boolean
}

type LibraryActivityHistoryResult = {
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

type InvalidateLibraryActivityHistory = (libraryId: Key) => Promise<void>

export function useLibraryActivityHistory(options: LibraryActivityHistoryOptions): LibraryActivityHistoryResult {
  const { libraryId, textFilter = '', types = [], limit = DEFAULT_PAGE_SIZE, enabled } = options
  const queryKey = [...libraryQueryKey(libraryId), 'activity', textFilter, types.join(','), limit]
  const {
    data, isInitialLoading, isFetching, isFetchingNextPage, hasNextPage, fetchNextPage, refetch, error,
  } = useInfiniteQuery<CatalogActivityHistoryDto, Error>({
    queryKey: queryKey,
    queryFn: ({ pageParam = 0, signal }) =>
      fetchLibraryActivityHistory({ ...options, libraryId: libraryId!, limit: limit, page: pageParam }, signal),
    getNextPageParam: (lastPage, allPages) => (lastPage.events.length === limit ? allPages.length : undefined),
    enabled: !!libraryId && enabled,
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

export function useInvalidateLibraryActivityHistory(): InvalidateLibraryActivityHistory {
  const queryClient = useQueryClient()
  return useCallback(async libraryId => {
    await queryClient.invalidateQueries({ queryKey: [...libraryQueryKey(libraryId), 'activity'] })
  }, [queryClient])
}

async function fetchLibraryActivityHistory(
  options: LibraryActivityHistoryOptions & { libraryId: Key; limit: number; page: number },
  signal?: AbortSignal,
): Promise<CatalogActivityHistoryDto> {
  const searchParams = optionalSearchParams({
    textFilter: { value: options.textFilter ?? '' },
    types: { value: options.types },
    limit: { value: options.limit },
    page: { value: options.page },
  })
  return portalRequestJson<CatalogActivityHistoryDto>(
    `/catalog/${encodeURIComponent(options.libraryId)}/activity?${searchParams}`,
    { method: 'GET' },
    { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true },
    signal,
  )
}
