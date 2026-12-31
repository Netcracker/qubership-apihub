import { type QueryKey, useInfiniteQuery } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'

import { useLibraryNextPageError } from '@portal/routes/root/LibraryPage/useLibraryNextPageError'
import { DEFAULT_PAGE_SIZE } from '@portal/utils/pagination'

type DashboardPagesOptions<TPage> = {
  queryKey: QueryKey
  enabled: boolean
  fetchPage: (page: number, signal?: AbortSignal) => Promise<TPage>
  staleTime?: number
}

export type DashboardPagesResult<TData> = {
  data: TData | undefined
  isLoading: boolean
  isFetching: boolean
  error: Error | null
  fetchNextPage: () => void
  hasNextPage: boolean | undefined
  isFetchingNextPage: boolean
  retry: () => void
}

export function useDashboardPages<T>(options: DashboardPagesOptions<T[]>): DashboardPagesResult<readonly T[]>
export function useDashboardPages<T>(
  options: DashboardPagesOptions<T[] | null>,
): DashboardPagesResult<readonly T[] | null>
export function useDashboardPages<T>({
  fetchPage,
  ...options
}: DashboardPagesOptions<T[] | null>): DashboardPagesResult<readonly T[] | null> {
  const {
    data: result,
    isInitialLoading: isLoading,
    isFetching,
    error,
    fetchNextPage: fetchNext,
    hasNextPage,
    isFetchingNextPage,
    refetch,
  } = useInfiniteQuery<T[] | null, Error>({
    ...options,
    queryFn: ({ pageParam = 0, signal }) => fetchPage(pageParam, signal),
    getNextPageParam: (lastPage, pages) => (lastPage?.length === DEFAULT_PAGE_SIZE ? pages.length : undefined),
    retry: false,
  })
  const isFetchNextPageError = useLibraryNextPageError(options.queryKey, error)
  const data = useMemo(() => result && selectData(result.pages), [result])
  const fetchNextPage = useCallback(() => {
    void fetchNext({ cancelRefetch: false })
  }, [fetchNext])
  const retry = useCallback(() => {
    if (isFetchNextPageError) {
      fetchNextPage()
    } else {
      void refetch()
    }
  }, [isFetchNextPageError, fetchNextPage, refetch])

  return { data, isLoading, isFetching, error, fetchNextPage, hasNextPage, isFetchingNextPage, retry }
}

function selectData<T>(pages: (T[] | null)[]): T[] | null {
  if (pages.every(page => page !== null)) {
    return pages.flat()
  }
  return pages[0] === null ? null : pages.flatMap(page => page ?? [])
}
