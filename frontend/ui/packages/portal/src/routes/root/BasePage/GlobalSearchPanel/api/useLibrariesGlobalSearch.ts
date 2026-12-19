import { useInfiniteQuery, type UseInfiniteQueryResult } from '@tanstack/react-query'
import { useCallback, useMemo, useRef } from 'react'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { optionalSearchParams } from '@netcracker/qubership-apihub-ui-shared/utils/search-params'

import {
  CatalogItemKinds,
  type CatalogItemsDto,
  type LibrarySearchResultDto,
  toLibrarySearchResults,
} from '@portal/entities/libraries'
import { useLibrariesEnabled } from '@portal/routes/root/useLibrariesEnabled'
import { requestJsonWithError } from '@portal/utils/requestJsonWithError'
import { LIBRARIES_API_BASE_PATH } from '@portal/utils/requests'
import { SEARCH_RESULTS_PAGE_SIZE } from '../globalSearchConstants'
import { normalizeTopLevelWorkspace } from './libraryGlobalSearch'

type LibrariesGlobalSearchOptions = {
  workspace?: Key
  textFilter: string
  enabled: boolean
  limit?: number
}

type LibrariesGlobalSearchResult =
  & Pick<
    UseInfiniteQueryResult<CatalogItemsDto, Error>,
    'fetchNextPage' | 'isFetchingNextPage' | 'hasNextPage' | 'error' | 'refetch'
  >
  & { libraries: LibrarySearchResultDto[]; isLoading: boolean; isFetchNextPageError: boolean }

export function useLibrariesGlobalSearch({
  workspace,
  textFilter,
  enabled,
  limit = SEARCH_RESULTS_PAGE_SIZE,
}: LibrariesGlobalSearchOptions): LibrariesGlobalSearchResult {
  const librariesEnabled = useLibrariesEnabled()
  const normalizedWorkspace = normalizeTopLevelWorkspace(workspace)
  const normalizedTextFilter = textFilter.trim()
  const isNextPageFetchRef = useRef(false)
  const {
    data,
    isInitialLoading,
    fetchNextPage: queryFetchNextPage,
    isFetchingNextPage,
    hasNextPage,
    error,
    refetch,
  } = useInfiniteQuery<
    CatalogItemsDto,
    Error
  >({
    queryKey: ['libraries-global-search', normalizedWorkspace, normalizedTextFilter, limit],
    enabled: librariesEnabled && enabled && !!normalizedWorkspace && !!normalizedTextFilter,
    queryFn: ({ pageParam, signal }) => {
      if (pageParam === undefined) {
        isNextPageFetchRef.current = false
      }
      const query = optionalSearchParams({
        kind: { value: CatalogItemKinds.LIBRARY },
        workspace: { value: normalizedWorkspace },
        textFilter: { value: normalizedTextFilter },
        limit: { value: limit },
        page: { value: pageParam ?? 0 },
      })
      return requestJsonWithError<CatalogItemsDto>(
        `/catalog/search?${query}`,
        { method: 'GET' },
        { basePath: LIBRARIES_API_BASE_PATH },
        signal,
      )
    },
    getNextPageParam: (lastPage, allPages) => (lastPage.items.length === limit ? allPages.length : undefined),
  })
  const fetchNextPage = useCallback<typeof queryFetchNextPage>((options) => {
    isNextPageFetchRef.current = true
    return queryFetchNextPage(options)
  }, [queryFetchNextPage])
  const libraries = useMemo(() => data?.pages.flatMap(page => toLibrarySearchResults(page.items)) ?? [], [data?.pages])
  return {
    libraries: libraries,
    isLoading: isInitialLoading,
    fetchNextPage: fetchNextPage,
    isFetchingNextPage: isFetchingNextPage,
    isFetchNextPageError: !!error && isNextPageFetchRef.current,
    hasNextPage: hasNextPage,
    error: error,
    refetch: refetch,
  }
}
