import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

import { DEFAULT_PAGE_SIZE } from '@portal/utils/pagination'
import { libraryQueryKey } from '@portal/routes/root/LibraryPage/libraryQueryKeys'
import type { LibraryClassDto, LibraryClassesDto, LibraryClassKind } from '@portal/entities/libraries'
import { LIBRARIES_API_BASE_PATH, portalRequestJson } from '@portal/utils/requests'


type LibraryClassFilters = {
  textFilter?: string
  kinds?: readonly LibraryClassKind[]
}

type LibraryClassPagesResult = {
  data: readonly LibraryClassDto[] | undefined
  isLoading: boolean
  error: Error | null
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
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isInitialLoading, error } = useInfiniteQuery<
    LibraryClassesDto,
    Error
  >({
    queryKey: [...libraryQueryKey(libraryId), 'classes', version, 'pages', textFilter, kinds],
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
    getNextPageParam: (lastPage, allPages) => (lastPage.classes.length === DEFAULT_PAGE_SIZE ? allPages.length : undefined),
  })
  const classes = useMemo(() => data?.pages.flatMap(page => page.classes), [data])
  return {
    data: classes,
    fetchNextPage: fetchNextPage,
    hasNextPage: hasNextPage,
    isFetchingNextPage: isFetchingNextPage,
    isLoading: isInitialLoading,
    error: error,
  }
}

export function useInvalidateLibraryClasses(): InvalidateLibraryClasses {
  const queryClient = useQueryClient()
  return useCallback(async libraryId => {
    const queryKey = [...libraryQueryKey(libraryId), 'classes']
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
  query.set('limit', String(DEFAULT_PAGE_SIZE))
  query.set('page', String(page))
  if (textFilter) {
    query.set('textFilter', textFilter)
  }
  kinds?.forEach(kind => query.append('kind', kind))
  return portalRequestJson<LibraryClassesDto>(
    `/libraries/${encodeURIComponent(libraryId)}/versions/${encodeURIComponent(version)}/classes?${query}`,
    { method: 'GET' },
    { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true },
    signal,
  )
}
