import { useInfiniteQuery, type UseInfiniteQueryResult } from '@tanstack/react-query'
import { useCallback, useMemo, useRef } from 'react'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { optionalSearchParams } from '@netcracker/qubership-apihub-ui-shared/utils/search-params'

import type { JavaClassSearchResultDto, JavaClassSearchResultsDto } from '@portal/entities/libraries'
import { useLibrariesEnabled } from '@portal/routes/root/useLibrariesEnabled'
import { requestJsonWithError } from '@portal/utils/requestJsonWithError'
import { LIBRARIES_API_BASE_PATH } from '@portal/utils/requests'
import { SEARCH_RESULTS_PAGE_SIZE } from '../globalSearchConstants'
import { normalizeTopLevelWorkspace } from './libraryGlobalSearch'

type JavaClassesGlobalSearchOptions = {
  workspace?: Key
  textFilter: string
  enabled: boolean
  limit?: number
}

type JavaClassesGlobalSearchResult =
  & Pick<
    UseInfiniteQueryResult<JavaClassSearchResultsDto, Error>,
    'fetchNextPage' | 'isFetchingNextPage' | 'hasNextPage' | 'error' | 'refetch'
  >
  & { classes: JavaClassSearchResultDto[]; isLoading: boolean; isFetchNextPageError: boolean }

export function useJavaClassesGlobalSearch({
  workspace,
  textFilter,
  enabled,
  limit = SEARCH_RESULTS_PAGE_SIZE,
}: JavaClassesGlobalSearchOptions): JavaClassesGlobalSearchResult {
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
    JavaClassSearchResultsDto,
    Error
  >({
    queryKey: ['java-classes-global-search', normalizedWorkspace, normalizedTextFilter, limit],
    enabled: librariesEnabled && enabled && !!normalizedWorkspace && !!normalizedTextFilter,
    queryFn: ({ pageParam, signal }) => {
      if (pageParam === undefined) {
        isNextPageFetchRef.current = false
      }
      const query = optionalSearchParams({
        workspace: { value: normalizedWorkspace },
        textFilter: { value: normalizedTextFilter },
        limit: { value: limit },
        page: { value: pageParam ?? 0 },
      })
      return requestJsonWithError<JavaClassSearchResultsDto>(
        `/catalog/search/classes?${query}`,
        { method: 'GET' },
        { basePath: LIBRARIES_API_BASE_PATH },
        signal,
      )
    },
    getNextPageParam: (lastPage, allPages) => (lastPage.classes.length === limit ? allPages.length : undefined),
  })
  const fetchNextPage = useCallback<typeof queryFetchNextPage>((options) => {
    isNextPageFetchRef.current = true
    return queryFetchNextPage(options)
  }, [queryFetchNextPage])
  const classes = useMemo(() => data?.pages.flatMap(page => page.classes) ?? [], [data?.pages])
  return {
    classes: classes,
    isLoading: isInitialLoading,
    fetchNextPage: fetchNextPage,
    isFetchingNextPage: isFetchingNextPage,
    isFetchNextPageError: !!error && isNextPageFetchRef.current,
    hasNextPage: hasNextPage,
    error: error,
    refetch: refetch,
  }
}
