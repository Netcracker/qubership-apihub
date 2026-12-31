import { type UseInfiniteQueryResult, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import type { VersionStatus } from '@netcracker/qubership-apihub-ui-shared/entities/version-status'

import { libraryQueryKey } from '@portal/routes/root/LibraryPage/libraryQueryKeys'
import {
  type LibraryVersion,
  type LibraryVersionDto,
  type LibraryVersions,
  LibraryVersionSortBy,
  LibraryVersionSortOrder,
  type LibraryVersionsDto,
  type LibraryVersionUpdateDto,
  toLibraryVersion,
} from '@portal/entities/libraries'
import { useInvalidateLibraryJavaApi } from '@portal/routes/root/LibraryPage/LibraryVersionPage/useLibraryJavaApi'
import { useInvalidateLibraryActivityHistory } from '@portal/routes/root/LibraryPage/useLibraryActivityHistory'
import { useLibraryNextPageError } from '@portal/routes/root/LibraryPage/useLibraryNextPageError'
import { useRemoveLibraryAvailableVersions } from '@portal/routes/root/LibraryPage/useLibraryAvailableVersions'
import { useInvalidateLibraries } from '@portal/routes/root/useLibraries'
import { useInvalidateLibrary } from '@portal/routes/root/useLibrary'
import { DEFAULT_PAGE_SIZE, fetchAllPages } from '@portal/utils/pagination'
import { LIBRARIES_API_BASE_PATH, portalRequestJson, portalRequestVoid } from '@portal/utils/requests'

const EMPTY_VERSIONS: LibraryVersion[] = []

type LibraryVersionsResult = {
  versions: LibraryVersion[]
  isLoading: boolean
  error: Error | null
}

type PagedLibraryVersionsOptions = Readonly<{
  libraryId: Key
  status?: VersionStatus
  textFilter?: string
  sortBy?: LibraryVersionSortBy
  sortOrder?: LibraryVersionSortOrder
  limit?: number
  enabled?: boolean
}>

type PagedLibraryVersionsResult = LibraryVersionsResult & Pick<
  UseInfiniteQueryResult<LibraryVersionsDto, Error>,
  'hasNextPage' | 'isFetching' | 'isFetchingNextPage' | 'fetchNextPage' | 'refetch'
> & { isFetchNextPageError: boolean }

type LibraryVersionsPageOptions = Omit<PagedLibraryVersionsOptions, 'enabled' | 'limit'> & {
  page: number
  limit: number
}

type LibraryVersionResult = {
  version: LibraryVersion | undefined
  isLoading: boolean
  error: Error | null
}

type InvalidateLibraryVersions = () => Promise<void>
type UpdateLibraryVersion = (value: LibraryVersionUpdateDto) => void
type DeleteLibraryVersion = (version: string) => Promise<void>

type UpdateLibraryVersionResult = {
  updateVersion: UpdateLibraryVersion
  isLoading: boolean
  isSuccess: boolean
  error: Error | null
}

type DeleteLibraryVersionResult = {
  deleteVersion: DeleteLibraryVersion
  isLoading: boolean
  isSuccess: boolean
  error: Error | null
}

export const libraryVersionsQueryKey = (
  libraryId: Key,
) => [...libraryQueryKey(libraryId), 'versions'] as const

export const libraryVersionQueryPrefix = (
  libraryId: Key,
) => [...libraryQueryKey(libraryId), 'version'] as const

export function useLibraryVersions(libraryId: Key, enabled = true): LibraryVersionsResult {
  const { data, isInitialLoading, error } = useQuery<LibraryVersions, Error>({
    queryKey: libraryVersionsQueryKey(libraryId),
    queryFn: ({ signal }) => getLibraryVersions(libraryId, signal),
    enabled: enabled && !!libraryId,
  })

  return { versions: data?.versions ?? EMPTY_VERSIONS, isLoading: isInitialLoading, error: error }
}

export function usePagedLibraryVersions({
  libraryId,
  status,
  textFilter = '',
  sortBy = LibraryVersionSortBy.CREATED_AT,
  sortOrder = LibraryVersionSortOrder.DESC,
  limit = DEFAULT_PAGE_SIZE,
  enabled = true,
}: PagedLibraryVersionsOptions): PagedLibraryVersionsResult {
  const queryKey = [...libraryVersionsQueryKey(libraryId), 'paged', { status, textFilter, sortBy, sortOrder, limit }]
  const {
    data, isInitialLoading, error, hasNextPage, isFetching, isFetchingNextPage, fetchNextPage, refetch,
  } = useInfiniteQuery<LibraryVersionsDto, Error>({
    queryKey: queryKey,
    queryFn: ({ pageParam = 0, signal }) =>
      getLibraryVersionsPage({
        libraryId: libraryId,
        status: status,
        textFilter: textFilter,
        sortBy: sortBy,
        sortOrder: sortOrder,
        page: pageParam,
        limit: limit,
      }, signal),
    getNextPageParam: (lastPage, allPages) => (lastPage.versions.length === limit ? allPages.length : undefined),
    enabled: enabled && !!libraryId,
  })
  const isFetchNextPageError = useLibraryNextPageError(queryKey, error)
  const versions = useMemo(
    () => data?.pages.flatMap(page => page.versions.map(toLibraryVersion)) ?? EMPTY_VERSIONS,
    [data],
  )
  const loadNextPage = useCallback(() => fetchNextPage({ cancelRefetch: false }), [fetchNextPage])
  return {
    versions: versions,
    isLoading: isInitialLoading,
    error: error,
    hasNextPage: hasNextPage,
    isFetching: isFetching,
    isFetchingNextPage: isFetchingNextPage,
    isFetchNextPageError: isFetchNextPageError,
    fetchNextPage: loadNextPage,
    refetch: refetch,
  }
}

export function useLibraryVersion(libraryId: Key, versionId: string): LibraryVersionResult {
  const { data, isInitialLoading, error } = useQuery<LibraryVersion, Error>({
    queryKey: [...libraryVersionQueryPrefix(libraryId), versionId],
    queryFn: ({ signal }) => getLibraryVersion(libraryId, versionId, signal),
    enabled: !!libraryId && !!versionId,
  })
  return { version: data, isLoading: isInitialLoading, error: error }
}

export function useInvalidateLibraryVersions(libraryId: Key): InvalidateLibraryVersions {
  const queryClient = useQueryClient()
  const invalidateActivityHistory = useInvalidateLibraryActivityHistory()
  const removeAvailableVersions = useRemoveLibraryAvailableVersions(libraryId)
  const invalidateLibraries = useInvalidateLibraries()
  const invalidateLibrary = useInvalidateLibrary()
  return useCallback(async () => {
    removeAvailableVersions()
    queryClient.removeQueries({ queryKey: libraryVersionsQueryKey(libraryId), type: 'inactive' })
    queryClient.removeQueries({ queryKey: libraryVersionQueryPrefix(libraryId), type: 'inactive' })
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: libraryVersionsQueryKey(libraryId) }),
      queryClient.invalidateQueries({ queryKey: libraryVersionQueryPrefix(libraryId) }),
      invalidateLibraries(),
      invalidateLibrary(libraryId),
      invalidateActivityHistory(libraryId),
    ])
  }, [queryClient, libraryId, removeAvailableVersions, invalidateLibraries, invalidateLibrary, invalidateActivityHistory])
}

export function useUpdateLibraryVersion(libraryId: Key, version: string): UpdateLibraryVersionResult {
  const invalidateVersions = useInvalidateLibraryVersions(libraryId)
  const { mutate, isLoading, isSuccess, error } = useMutation<LibraryVersion, Error, LibraryVersionUpdateDto>({
    mutationFn: value => updateLibraryVersion(libraryId, version, value),
    onSuccess: invalidateVersions,
  })
  return { updateVersion: mutate, isLoading: isLoading, isSuccess: isSuccess, error: error }
}

export function useDeleteLibraryVersion(libraryId: Key): DeleteLibraryVersionResult {
  const invalidateVersions = useInvalidateLibraryVersions(libraryId)
  const invalidateLibraryJavaApi = useInvalidateLibraryJavaApi()
  const { mutateAsync, isLoading, isSuccess, error } = useMutation<void, Error, string>({
    mutationFn: version => deleteLibraryVersion(libraryId, version),
    onSuccess: async () => {
      await Promise.all([invalidateVersions(), invalidateLibraryJavaApi(libraryId)])
    },
  })
  return { deleteVersion: mutateAsync, isLoading: isLoading, isSuccess: isSuccess, error: error }
}

async function updateLibraryVersion(
  libraryId: Key,
  version: string,
  value: LibraryVersionUpdateDto,
): Promise<LibraryVersion> {
  const result = await portalRequestJson<LibraryVersionDto>(
    `/libraries/${encodeURIComponent(libraryId)}/versions/${encodeURIComponent(version)}`,
    { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) },
    { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true },
  )
  return toLibraryVersion(result)
}

async function deleteLibraryVersion(libraryId: Key, version: string): Promise<void> {
  return portalRequestVoid(
    `/libraries/${encodeURIComponent(libraryId)}/versions/${encodeURIComponent(version)}`,
    { method: 'DELETE' },
    { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true },
  )
}

async function getLibraryVersions(libraryId: Key, signal?: AbortSignal): Promise<LibraryVersions> {
  const versions = await fetchAllPages(async (page, limit) => {
    const result = await getLibraryVersionsPage({ libraryId, page, limit }, signal)
    return result.versions
  }, signal)
  return { versions: versions.map(toLibraryVersion) }
}

async function getLibraryVersionsPage(
  { libraryId, status, textFilter, sortBy, sortOrder, page, limit }: LibraryVersionsPageOptions,
  signal: AbortSignal | undefined,
): Promise<LibraryVersionsDto> {
  const query = new URLSearchParams({ limit: String(limit), page: String(page) })
  if (status) {
    query.set('status', status)
  }
  if (textFilter !== undefined) {
    query.set('textFilter', textFilter)
  }
  if (sortBy) {
    query.set('sortBy', sortBy)
  }
  if (sortOrder) {
    query.set('sortOrder', sortOrder)
  }
  return portalRequestJson<LibraryVersionsDto>(
    `/libraries/${encodeURIComponent(libraryId)}/versions?${query}`,
    { method: 'GET' },
    { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true },
    signal,
  )
}

async function getLibraryVersion(
  libraryId: Key,
  versionId: string,
  signal?: AbortSignal,
): Promise<LibraryVersion> {
  const result = await portalRequestJson<LibraryVersionDto>(
    `/libraries/${encodeURIComponent(libraryId)}/versions/${encodeURIComponent(versionId)}`,
    { method: 'GET' },
    { basePath: LIBRARIES_API_BASE_PATH, ignoreNotFound: true, suppressGlobalError: true },
    signal,
  )
  return toLibraryVersion(result)
}
