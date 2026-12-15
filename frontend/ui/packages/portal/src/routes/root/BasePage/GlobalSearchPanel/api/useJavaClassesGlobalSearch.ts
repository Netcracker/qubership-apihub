import { useMemo } from 'react'
import { useInfiniteQuery, type UseInfiniteQueryResult } from '@tanstack/react-query'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { optionalSearchParams } from '@netcracker/qubership-apihub-ui-shared/utils/search-params'

import type { JavaClassSearchResultDto, JavaClassSearchResultsDto, LibraryClassDto } from '@portal/entities/libraries'
import { useLibrariesEnabled } from '@portal/routes/root/useLibrariesEnabled'
import { requestJsonWithError } from '@portal/utils/requestJsonWithError'
import { LIBRARIES_API_BASE_PATH } from '@portal/utils/requests'
import { SEARCH_RESULTS_PAGE_SIZE } from '../globalSearchConstants'
import { normalizeJavaClassKinds, normalizeSearchLimit, normalizeTopLevelWorkspace } from './libraryGlobalSearch'

type JavaClassesGlobalSearchOptions = {
  workspace?: Key
  textFilter: string
  libraryId?: Key
  version?: string
  kinds?: readonly LibraryClassDto['kind'][]
  enabled: boolean
  limit?: number
}

type JavaClassesGlobalSearchResult =
  & Pick<UseInfiniteQueryResult<JavaClassSearchResultsDto, Error>,
    'fetchNextPage' | 'isFetchingNextPage' | 'hasNextPage' | 'error'>
  & { classes: JavaClassSearchResultDto[]; isLoading: boolean }

export function useJavaClassesGlobalSearch({
  workspace, textFilter, libraryId, version, kinds, enabled, limit = SEARCH_RESULTS_PAGE_SIZE,
}: JavaClassesGlobalSearchOptions): JavaClassesGlobalSearchResult {
  const librariesEnabled = useLibrariesEnabled()
  const normalizedWorkspace = normalizeTopLevelWorkspace(workspace)
  const normalizedTextFilter = textFilter.trim()
  const normalizedLibraryId = libraryId?.trim() || undefined
  const normalizedVersion = version?.trim() || undefined
  const scopedVersion = normalizedLibraryId ? normalizedVersion : undefined
  const normalizedLimit = normalizeSearchLimit(limit)
  const normalizedKinds = normalizeJavaClassKinds(kinds)
  const { data, isInitialLoading, fetchNextPage, isFetchingNextPage, hasNextPage, error } = useInfiniteQuery<
    JavaClassSearchResultsDto, Error
  >({
    queryKey: ['java-classes-global-search', normalizedWorkspace, normalizedTextFilter,
      normalizedLibraryId, scopedVersion, normalizedKinds, normalizedLimit],
    enabled: librariesEnabled && enabled && !!normalizedWorkspace && !!normalizedTextFilter && normalizedLimit !== undefined,
    queryFn: ({ pageParam = 0, signal }) => {
      const query = optionalSearchParams({
        workspace: { value: normalizedWorkspace },
        textFilter: { value: normalizedTextFilter },
        libraryId: { value: normalizedLibraryId },
        version: { value: scopedVersion },
        kind: { value: normalizedKinds },
        limit: { value: normalizedLimit },
        page: { value: pageParam },
      })
      return requestJsonWithError<JavaClassSearchResultsDto>(
        `/search/classes?${query}`, { method: 'GET' }, { basePath: LIBRARIES_API_BASE_PATH }, signal,
      )
    },
    getNextPageParam: (lastPage, allPages) => (lastPage.classes.length === normalizedLimit ? allPages.length : undefined),
  })
  const classes = useMemo(() => data?.pages.flatMap(page => page.classes) ?? [], [data?.pages])
  return {
    classes: classes,
    isLoading: isInitialLoading,
    fetchNextPage: fetchNextPage,
    isFetchingNextPage: isFetchingNextPage,
    hasNextPage: hasNextPage,
    error: error,
  }
}
