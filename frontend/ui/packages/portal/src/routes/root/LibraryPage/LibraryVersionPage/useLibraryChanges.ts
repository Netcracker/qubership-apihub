import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'

import { JavaApiChangesClassListBuilder, type JavaApiClassListItem } from '@netcracker/qubership-apihub-api-doc-viewer'
import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import type { LibraryChangeDto, LibraryChangesDto, LibraryChangesSummaryDto } from '@portal/entities/libraries'
import { useAutoFetchInfinitePages } from '@portal/routes/root/PortalPage/VersionPage/useAutoFetchInfinitePages'
import { requestJsonWithError } from '@portal/utils/requestJsonWithError'
import { LIBRARIES_API_BASE_PATH } from '@portal/utils/requests'
import {
  type JavaChangesSummary,
  type PreviousLibraryVersion,
  setPreviousLibraryVersion,
  toChangesSummary,
} from './javaapi/javaApi'

export const CHANGES_QUERY_KEY = 'library-changes'
export const SUMMARY_QUERY_KEY = 'library-changes-summary'
const PAGE_SIZE = 100

const COMPARISON_NOT_FOUND_CODES = ['3200', 'LIBRARY_COMPARISON_NOT_FOUND']

type LibraryChangesResult = {
  data: Readonly<{ classes: readonly JavaApiClassListItem[] }> | null | undefined
  isLoading: boolean
  error: Error | null
  hasNextPage: boolean | undefined
  isFetchingNextPage: boolean
  fetchNextPage: () => void
}

type LibraryChangesSummaryResult = {
  data: JavaChangesSummary | null | undefined
  isLoading: boolean
  error: Error | null
}

type InvalidateLibraryChanges = (libraryId: Key) => Promise<void>

export function useLibraryChangesSummary(
  libraryId: Key | undefined,
  version: string | undefined,
  previous?: PreviousLibraryVersion,
): LibraryChangesSummaryResult {
  const queryKey = [SUMMARY_QUERY_KEY, libraryId, version, previous?.previousLibraryId, previous?.previousVersion]
  const { data, isLoading, error } = useQuery<JavaChangesSummary | null, Error>({
    queryKey: queryKey,
    queryFn: async ({ signal }) => {
      const dto = await getLibraryChanges<LibraryChangesSummaryDto>(
        libraryId!,
        version!,
        'changes/summary',
        previous,
        signal,
      )
      return dto ? toChangesSummary(dto.changeCounts) : null
    },
    enabled: !!libraryId && !!version,
    staleTime: Infinity,
  })
  return {
    data: data,
    isLoading: isLoading,
    error: error,
  }
}

export function useLibraryChanges(
  libraryId: Key | undefined,
  version: string | undefined,
  previous: PreviousLibraryVersion | undefined,
  loadAll: boolean,
): LibraryChangesResult {
  const queryKey = [CHANGES_QUERY_KEY, libraryId, version, previous?.previousLibraryId, previous?.previousVersion]
  const { data, isLoading, error, fetchNextPage, isFetchingNextPage, hasNextPage } = useInfiniteQuery<
    LibraryChangesDto | null,
    Error
  >({
    queryKey: queryKey,
    queryFn: ({ pageParam = 0, signal }) =>
      getLibraryChanges<LibraryChangesDto>(
        libraryId!,
        version!,
        'changes',
        previous,
        signal,
        pageParam,
      ),
    enabled: !!libraryId && !!version,
    staleTime: Infinity,
    getNextPageParam: (lastPage, allPages) => (lastPage?.changes.length === PAGE_SIZE ? allPages.length : undefined),
  })
  useAutoFetchInfinitePages({
    isLoading: isLoading,
    isFetchingNextPage: isFetchingNextPage,
    hasNextPage: hasNextPage,
    fetchNextPage: fetchNextPage,
    enabled: loadAll && !error,
  })
  const result = useMemo(() => {
    if (!data) return undefined
    return buildLibraryChanges(data.pages, hasNextPage)
  }, [data, hasNextPage])
  return {
    data: result,
    isLoading: isLoading,
    error: error,
    hasNextPage: hasNextPage,
    isFetchingNextPage: isFetchingNextPage,
    fetchNextPage: fetchNextPage,
  }
}

export function buildLibraryChanges(
  pages: readonly (LibraryChangesDto | null)[],
  hasNextPage: boolean | undefined,
): Readonly<{ classes: readonly JavaApiClassListItem[] }> | null {
  if (pages.some(page => page === null)) return null
  const changes: LibraryChangeDto[] = pages.flatMap(page => page?.changes ?? [])
  const firstRowIndices = new Map<string, number>()
  changes.forEach((row: LibraryChangeDto, index: number) => {
    if (!firstRowIndices.has(row.classId)) firstRowIndices.set(row.classId, index)
  })
  const classes: JavaApiClassListItem[] = new JavaApiChangesClassListBuilder({ changes }).build()
  const lastClassId: string | undefined = changes[changes.length - 1]?.classId
  return {
    classes: classes
      // Rows of a class are contiguous, so only the last loaded class can still be incomplete.
      .filter((javaClass: JavaApiClassListItem) => !hasNextPage || javaClass.className !== lastClassId)
      .sort((left: JavaApiClassListItem, right: JavaApiClassListItem) =>
        firstRowIndices.get(left.className)! - firstRowIndices.get(right.className)!,
      ),
  }
}

export function useInvalidateLibraryChanges(): InvalidateLibraryChanges {
  const queryClient = useQueryClient()
  return useCallback(async libraryId => {
    const queryKeys = [[CHANGES_QUERY_KEY, libraryId], [SUMMARY_QUERY_KEY, libraryId]]
    // Remove inactive entries first: refetchOnMount is off, so a cache that only went stale would be shown again
    queryKeys.forEach(queryKey => queryClient.removeQueries({ queryKey: queryKey, type: 'inactive' }))
    await Promise.all(queryKeys.map(queryKey => queryClient.invalidateQueries({ queryKey })))
  }, [queryClient])
}

export async function getLibraryChanges<T extends object>(
  libraryId: Key,
  version: string,
  resource: 'changes' | 'changes/summary',
  previous?: PreviousLibraryVersion,
  signal?: AbortSignal,
  page?: number,
  classId?: string,
): Promise<T | null> {
  const query = new URLSearchParams()
  if (classId) query.set('classId', classId)
  if (page !== undefined) {
    query.set('limit', String(PAGE_SIZE))
    query.set('page', String(page))
  }
  setPreviousLibraryVersion(query, previous)
  try {
    return await requestJsonWithError<T>(
      `/libraries/${encodeURIComponent(libraryId)}/versions/${encodeURIComponent(version)}/${resource}?${query}`,
      { method: 'GET' },
      { basePath: LIBRARIES_API_BASE_PATH },
      signal,
    )
  } catch (error) {
    if (
      error instanceof HttpError && error.status === 404 && COMPARISON_NOT_FOUND_CODES.includes(error.code)
    ) return null
    throw error
  }
}
