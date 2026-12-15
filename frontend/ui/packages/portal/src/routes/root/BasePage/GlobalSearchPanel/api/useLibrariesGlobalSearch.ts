import { useMemo } from 'react'
import { useInfiniteQuery, type UseInfiniteQueryResult } from '@tanstack/react-query'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { optionalSearchParams } from '@netcracker/qubership-apihub-ui-shared/utils/search-params'

import type { LibrarySearchResultDto, LibrarySearchResultsDto } from '@portal/entities/libraries'
import { useLibrariesEnabled } from '@portal/routes/root/useLibrariesEnabled'
import { requestJsonWithError } from '@portal/utils/requestJsonWithError'
import { LIBRARIES_API_BASE_PATH } from '@portal/utils/requests'
import { SEARCH_RESULTS_PAGE_SIZE } from '../globalSearchConstants'
import { normalizeSearchLimit, normalizeTopLevelWorkspace } from './libraryGlobalSearch'

type LibrariesGlobalSearchOptions = {
  workspace?: Key
  textFilter: string
  language?: LibrarySearchResultDto['language']
  repository?: string
  enabled: boolean
  limit?: number
}

type LibrariesGlobalSearchResult =
  & Pick<UseInfiniteQueryResult<LibrarySearchResultsDto, Error>,
    'fetchNextPage' | 'isFetchingNextPage' | 'hasNextPage' | 'error'>
  & { libraries: LibrarySearchResultDto[]; isLoading: boolean }

export function useLibrariesGlobalSearch({
  workspace, textFilter, language, repository, enabled, limit = SEARCH_RESULTS_PAGE_SIZE,
}: LibrariesGlobalSearchOptions): LibrariesGlobalSearchResult {
  const librariesEnabled = useLibrariesEnabled()
  const normalizedWorkspace = normalizeTopLevelWorkspace(workspace)
  const normalizedTextFilter = textFilter.trim()
  const normalizedRepository = repository?.trim() || undefined
  const normalizedLimit = normalizeSearchLimit(limit)
  const { data, isInitialLoading, fetchNextPage, isFetchingNextPage, hasNextPage, error } = useInfiniteQuery<
    LibrarySearchResultsDto, Error
  >({
    queryKey: ['libraries-global-search', normalizedWorkspace, normalizedTextFilter,
      language, normalizedRepository, normalizedLimit],
    enabled: librariesEnabled && enabled && !!normalizedWorkspace && !!normalizedTextFilter && normalizedLimit !== undefined,
    queryFn: ({ pageParam = 0, signal }) => {
      const query = optionalSearchParams({
        workspace: { value: normalizedWorkspace },
        textFilter: { value: normalizedTextFilter },
        language: { value: language },
        repository: { value: normalizedRepository },
        limit: { value: normalizedLimit },
        page: { value: pageParam },
      })
      return requestJsonWithError<LibrarySearchResultsDto>(
        `/search/libraries?${query}`, { method: 'GET' }, { basePath: LIBRARIES_API_BASE_PATH }, signal,
      )
    },
    getNextPageParam: (lastPage, allPages) => (lastPage.libraries.length === normalizedLimit ? allPages.length : undefined),
  })
  const libraries = useMemo(() => data?.pages.flatMap(page => page.libraries) ?? [], [data?.pages])
  return {
    libraries: libraries,
    isLoading: isInitialLoading,
    fetchNextPage: fetchNextPage,
    isFetchingNextPage: isFetchingNextPage,
    hasNextPage: hasNextPage,
    error: error,
  }
}
