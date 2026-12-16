import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

import type { LibraryClassDto, LibraryClassesDto } from '@portal/entities/libraries'
import { requestJsonWithError } from '@portal/utils/requestJsonWithError'
import { LIBRARIES_API_BASE_PATH } from '@portal/utils/requests'

export const CLASSES_QUERY_KEY = 'library-classes'
const PAGE_SIZE = 100

type LibraryClassesResult = {
  data: readonly LibraryClassDto[] | undefined
  isLoading: boolean
  error: Error | null
}

type LibraryClassFilters = {
  textFilter?: string
  kinds?: readonly LibraryClassDto['kind'][]
}

type LibraryClassPagesResult = LibraryClassesResult & {
  fetchNextPage: () => void
  hasNextPage: boolean | undefined
  isFetchingNextPage: boolean
}

type InvalidateLibraryClasses = (libraryId: Key) => Promise<void>

export function useLibraryClassPages(
  libraryId: Key | undefined,
  version: string | undefined,
  { textFilter, kinds }: LibraryClassFilters,
): LibraryClassPagesResult {
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isLoading, error } = useInfiniteQuery<
    LibraryClassesDto,
    Error
  >({
    queryKey: [CLASSES_QUERY_KEY, libraryId, version, 'pages', textFilter, kinds],
    queryFn: ({ pageParam = 0, signal }) =>
      getLibraryClasses(
        libraryId!,
        version!,
        pageParam,
        signal,
        { textFilter, kinds },
      ),
    enabled: !!libraryId && !!version,
    staleTime: Infinity,
    getNextPageParam: (lastPage, allPages) => (lastPage.classes.length === PAGE_SIZE ? allPages.length : undefined),
  })
  return {
    data: useMemo(() => data?.pages.flatMap(page => page.classes), [data]),
    fetchNextPage: fetchNextPage,
    hasNextPage: hasNextPage,
    isFetchingNextPage: isFetchingNextPage,
    isLoading: isLoading,
    error: error,
  }
}

export function useInvalidateLibraryClasses(): InvalidateLibraryClasses {
  const queryClient = useQueryClient()
  return useCallback(async libraryId => {
    const queryKey = [CLASSES_QUERY_KEY, libraryId]
    // Remove inactive entries first: refetchOnMount is off, so a cache that only went stale would be shown again
    queryClient.removeQueries({ queryKey: queryKey, type: 'inactive' })
    await queryClient.invalidateQueries({ queryKey })
  }, [queryClient])
}

async function getLibraryClasses(
  libraryId: Key,
  version: string,
  page: number,
  signal?: AbortSignal,
  { textFilter, kinds }: LibraryClassFilters = {},
): Promise<LibraryClassesDto> {
  const query = new URLSearchParams()
  query.set('limit', String(PAGE_SIZE))
  query.set('page', String(page))
  if (textFilter) {
    query.set('textFilter', textFilter)
  }
  kinds?.forEach(kind => query.append('kind', kind))
  return requestJsonWithError<LibraryClassesDto>(
    `/libraries/${encodeURIComponent(libraryId)}/versions/${encodeURIComponent(version)}/classes?${query}`,
    { method: 'GET' },
    { basePath: LIBRARIES_API_BASE_PATH },
    signal,
  )
}
