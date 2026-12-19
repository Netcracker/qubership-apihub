import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'

import type { JavaApiClassListItem, JavaApiTypeKind } from '@netcracker/qubership-apihub-api-doc-viewer'
import type { ChangeSeverity } from '@netcracker/qubership-apihub-ui-shared/entities/change-severities'
import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import {
  type LibraryChangedClassDto,
  type LibraryChangedClassesDto,
  type LibraryChangesDto,
  type LibraryChangesSummaryDto,
  type LibraryClassKind,
  LibraryClassKinds,
} from '@portal/entities/libraries'
import { requestJsonWithError } from '@portal/utils/requestJsonWithError'
import { LIBRARIES_API_BASE_PATH } from '@portal/utils/requests'
import {
  type JavaChangesSummary,
  type PreviousLibraryVersion,
  setPreviousLibraryVersion,
  toChangesSummary,
} from './javaapi/javaApi'
import { LIBRARY_CLASS_CHANGES_QUERY_KEY } from './libraryChangesQueryKeys'

export const CHANGES_QUERY_KEY = 'library-changes'
export const SUMMARY_QUERY_KEY = 'library-changes-summary'
const PAGE_SIZE = 100

const COMPARISON_NOT_FOUND_CODES = ['3200', 'LIBRARY_COMPARISON_NOT_FOUND']

type LibraryChangesFilters = {
  textFilter?: string
  kinds?: readonly LibraryClassKind[]
  severities?: readonly ChangeSeverity[]
}

const KIND_TO_TYPE_KIND: Record<LibraryClassKind, JavaApiTypeKind> = {
  [LibraryClassKinds.CLASS]: 'CLASS',
  [LibraryClassKinds.INTERFACE]: 'INTERFACE',
  [LibraryClassKinds.ENUM]: 'ENUM',
  [LibraryClassKinds.ANNOTATION]: 'ANNOTATION',
  [LibraryClassKinds.RECORD]: 'RECORD',
}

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
  { textFilter, kinds, severities }: LibraryChangesFilters,
): LibraryChangesResult {
  const queryKey = [
    CHANGES_QUERY_KEY,
    libraryId,
    version,
    previous?.previousLibraryId,
    previous?.previousVersion,
    textFilter,
    kinds,
    severities,
  ]
  const { data, isLoading, error, fetchNextPage, isFetchingNextPage, hasNextPage } = useInfiniteQuery<
    LibraryChangedClassesDto | null,
    Error
  >({
    queryKey: queryKey,
    queryFn: ({ pageParam = 0, signal }) =>
      getLibraryChangedClasses(libraryId!, version!, previous, { textFilter, kinds, severities }, signal, pageParam),
    enabled: !!libraryId && !!version,
    staleTime: Infinity,
    getNextPageParam: (lastPage, allPages) => (lastPage?.classes.length === PAGE_SIZE ? allPages.length : undefined),
  })
  const result = useMemo(() => {
    if (!data) {
      return undefined
    }
    if (data.pages.some(page => page === null)) {
      return null
    }
    return { classes: data.pages.flatMap(page => page?.classes.map(toChangedClassListItem) ?? []) }
  }, [data])
  return {
    data: result,
    isLoading: isLoading,
    error: error,
    hasNextPage: hasNextPage,
    isFetchingNextPage: isFetchingNextPage,
    fetchNextPage: fetchNextPage,
  }
}

export function useInvalidateLibraryChanges(): InvalidateLibraryChanges {
  const queryClient = useQueryClient()
  return useCallback(async libraryId => {
    const queryKeys = [
      [CHANGES_QUERY_KEY, libraryId],
      [SUMMARY_QUERY_KEY, libraryId],
      [LIBRARY_CLASS_CHANGES_QUERY_KEY, libraryId],
    ]
    // Remove inactive entries first: refetchOnMount is off, so a cache that only went stale would be shown again
    queryKeys.forEach(queryKey => queryClient.removeQueries({ queryKey: queryKey, type: 'inactive' }))
    await Promise.all(queryKeys.map(queryKey => queryClient.invalidateQueries({ queryKey })))
  }, [queryClient])
}

export function getLibraryChangedClasses(
  libraryId: Key,
  version: string,
  previous: PreviousLibraryVersion | undefined,
  filters: LibraryChangesFilters,
  signal?: AbortSignal,
  page = 0,
): Promise<LibraryChangedClassesDto | null> {
  return getLibraryChanges(libraryId, version, 'changes', previous, signal, page, filters)
}

export function getLibraryClassChanges(
  libraryId: Key,
  version: string,
  classId: string,
  previous?: PreviousLibraryVersion,
  signal?: AbortSignal,
  page = 0,
): Promise<LibraryChangesDto | null> {
  return getLibraryChanges(libraryId, version, `classes/${encodeURIComponent(classId)}/changes`, previous, signal, page)
}

export function toChangedClassListItem(value: LibraryChangedClassDto): JavaApiClassListItem {
  const packageEnd = value.classId.lastIndexOf('.')
  const { methods, constructors, fields } = value.memberCounts
  return {
    className: value.classId,
    displayName: value.classId.slice(packageEnd + 1).replaceAll('$', '.'),
    packageName: value.classId.slice(0, Math.max(0, packageEnd)),
    typeKind: KIND_TO_TYPE_KIND[value.kind],
    changeAction: value.status,
    changeCounts: value.changeCounts,
    memberCount: methods + constructors + fields,
    memberKindCounts: { METHOD: methods, CONSTRUCTOR: constructors, FIELD: fields },
    changes: [],
    elements: [],
  }
}

async function getLibraryChanges<T extends object>(
  libraryId: Key,
  version: string,
  resource: string,
  previous?: PreviousLibraryVersion,
  signal?: AbortSignal,
  page?: number,
  filters: LibraryChangesFilters = {},
): Promise<T | null> {
  const query = new URLSearchParams()
  if (filters.textFilter) {
    query.set('textFilter', filters.textFilter)
  }
  filters.kinds?.forEach(kind => query.append('kind', kind))
  filters.severities?.forEach(severity => query.append('severity', severity))
  if (page !== undefined) {
    query.set('limit', String(PAGE_SIZE))
    query.set('page', String(page))
  }
  setPreviousLibraryVersion(query, previous)
  const queryString = query.toString()
  const path = `/libraries/${encodeURIComponent(libraryId)}/versions/${encodeURIComponent(version)}/${resource}`
  const url = queryString ? `${path}?${queryString}` : path
  try {
    return await requestJsonWithError<T>(
      url,
      { method: 'GET' },
      { basePath: LIBRARIES_API_BASE_PATH },
      signal,
    )
  } catch (error) {
    if (
      error instanceof HttpError && error.status === 404 && COMPARISON_NOT_FOUND_CODES.includes(error.code)
    ) {
      return null
    }
    throw error
  }
}
