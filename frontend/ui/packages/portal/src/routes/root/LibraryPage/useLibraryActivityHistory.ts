import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { optionalSearchParams } from '@netcracker/qubership-apihub-ui-shared/utils/search-params'

import type {
  LibraryActivityHistoryDto,
  LibraryActivityItemDto,
  LibraryActivityType,
} from '@portal/entities/libraryActivities'
import { requestJsonWithError } from '@portal/utils/requestJsonWithError'
import { LIBRARIES_API_BASE_PATH } from '@portal/utils/requests'

export const LIBRARY_ACTIVITY_HISTORY_QUERY_KEY = 'library-activity-history-query-key'

type LibraryActivityHistoryOptions = {
  libraryId: Key | undefined
  textFilter?: string
  types?: ReadonlyArray<LibraryActivityType>
  limit?: number
  enabled: boolean
}

type LibraryActivityHistoryResult = {
  activities: ReadonlyArray<LibraryActivityItemDto>
  isLoading: boolean
  isFetchingNextPage: boolean
  hasNextPage: boolean | undefined
  fetchNextPage: () => void
  error: Error | null
}

type InvalidateLibraryActivityHistory = (libraryId: Key) => Promise<void>

export function useLibraryActivityHistory(options: LibraryActivityHistoryOptions): LibraryActivityHistoryResult {
  const { libraryId, textFilter = '', types = [], limit = 100, enabled } = options
  const { data, isInitialLoading, isFetchingNextPage, hasNextPage, fetchNextPage, error } = useInfiniteQuery<
    LibraryActivityHistoryDto,
    Error
  >({
    queryKey: [LIBRARY_ACTIVITY_HISTORY_QUERY_KEY, libraryId, textFilter, types.join(','), limit],
    queryFn: ({ pageParam = 0, signal }) =>
      fetchLibraryActivityHistory({ ...options, libraryId: libraryId!, limit: limit, page: pageParam }, signal),
    getNextPageParam: (lastPage, allPages) => (lastPage.events.length === limit ? allPages.length : undefined),
    enabled: !!libraryId && enabled,
    cacheTime: 1000,
    refetchOnMount: true,
  })

  const activities = useMemo(() => data?.pages.flatMap(page => page.events) ?? [], [data])
  return {
    activities: activities,
    isLoading: isInitialLoading,
    isFetchingNextPage: isFetchingNextPage,
    hasNextPage: hasNextPage,
    fetchNextPage: fetchNextPage,
    error: error,
  }
}

export function useInvalidateLibraryActivityHistory(): InvalidateLibraryActivityHistory {
  const queryClient = useQueryClient()
  return useCallback(async libraryId => {
    await queryClient.invalidateQueries({ queryKey: [LIBRARY_ACTIVITY_HISTORY_QUERY_KEY, libraryId] })
  }, [queryClient])
}

async function fetchLibraryActivityHistory(
  options: LibraryActivityHistoryOptions & { libraryId: Key; limit: number; page: number },
  signal?: AbortSignal,
): Promise<LibraryActivityHistoryDto> {
  const searchParams = optionalSearchParams({
    textFilter: { value: options.textFilter ?? '' },
    types: { value: options.types },
    limit: { value: options.limit },
    page: { value: options.page },
  })
  return requestJsonWithError<LibraryActivityHistoryDto>(
    `/libraries/${encodeURIComponent(options.libraryId)}/activity?${searchParams}`,
    { method: 'GET' },
    { basePath: LIBRARIES_API_BASE_PATH },
    signal,
  )
}
