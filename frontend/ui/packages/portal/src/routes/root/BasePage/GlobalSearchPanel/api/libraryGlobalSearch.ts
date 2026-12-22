import { useInfiniteQuery, type UseInfiniteQueryResult } from '@tanstack/react-query'
import { useCallback, useMemo, useRef } from 'react'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { useLibrariesBackendEnabled } from '@netcracker/qubership-apihub-ui-shared/features/system-extensions/useSystemExtensions'
import { optionalSearchParams } from '@netcracker/qubership-apihub-ui-shared/utils/search-params'

import { LIBRARIES_API_BASE_PATH, portalRequestJson } from '@portal/utils/requests'
import { SEARCH_RESULTS_PAGE_SIZE } from '../globalSearchConstants'

export type LibraryGlobalSearchOptions = {
  workspace?: Key
  textFilter: string
  enabled: boolean
  limit?: number
}

type LibraryGlobalSearchConfig<Page, Item> = {
  queryKey: string
  path: string
  kind?: string
  pageSize: (page: Page) => number
  toItems: (page: Page) => Item[]
}

type LibraryGlobalSearchResult<Page, Item> = Pick<
  UseInfiniteQueryResult<Page, Error>,
  'fetchNextPage' | 'isFetchingNextPage' | 'hasNextPage' | 'error' | 'refetch'
> & {
  items: Item[]
  isLoading: boolean
  isFetchNextPageError: boolean
}

export function useLibraryGlobalSearch<Page extends object, Item>(
  { workspace, textFilter, enabled, limit = SEARCH_RESULTS_PAGE_SIZE }: LibraryGlobalSearchOptions,
  { queryKey, path, kind, pageSize, toItems }: LibraryGlobalSearchConfig<Page, Item>,
): LibraryGlobalSearchResult<Page, Item> {
  const librariesEnabled = useLibrariesBackendEnabled()
  const normalizedWorkspace = normalizeTopLevelWorkspace(workspace)
  const normalizedTextFilter = textFilter.trim()
  const fetchingNextPage = useRef(false)
  const result = useInfiniteQuery<Page, Error>({
    queryKey: [queryKey, normalizedWorkspace, normalizedTextFilter, limit],
    enabled: librariesEnabled && enabled && !!normalizedWorkspace && !!normalizedTextFilter,
    queryFn: ({ pageParam, signal }) => {
      if (pageParam === undefined) {
        fetchingNextPage.current = false
      }
      const query = optionalSearchParams({
        ...(kind ? { kind: { value: kind } } : {}),
        workspace: { value: normalizedWorkspace },
        textFilter: { value: normalizedTextFilter },
        limit: { value: limit },
        page: { value: pageParam ?? 0 },
      })
      return portalRequestJson<Page>(
        `${path}?${query}`,
        { method: 'GET' },
        { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true },
        signal,
      )
    },
    getNextPageParam: (lastPage, allPages) => (pageSize(lastPage) === limit ? allPages.length : undefined),
  })
  const { data, error, fetchNextPage: loadNextPage, hasNextPage, isFetchingNextPage, isInitialLoading, refetch } =
    result
  const fetchNextPage = useCallback<typeof loadNextPage>(options => {
    fetchingNextPage.current = true
    return loadNextPage(options)
  }, [loadNextPage])
  const items = useMemo(() => data?.pages.flatMap(toItems) ?? [], [data?.pages, toItems])
  return {
    items: items,
    error: error,
    fetchNextPage: fetchNextPage,
    hasNextPage: hasNextPage,
    isFetchingNextPage: isFetchingNextPage,
    isFetchNextPageError: !!error && fetchingNextPage.current,
    isLoading: isInitialLoading,
    refetch: refetch,
  }
}

export function normalizeTopLevelWorkspace(workspace?: string): string | undefined {
  const normalized = workspace?.trim()
  return normalized && !normalized.includes('.') ? normalized : undefined
}
