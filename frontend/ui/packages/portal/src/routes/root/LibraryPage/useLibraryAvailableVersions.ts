import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

import { DEFAULT_PAGE_SIZE } from '@portal/utils/pagination'
import { libraryQueryKey } from '@portal/routes/root/LibraryPage/libraryQueryKeys'
import type { LibraryAvailableVersionsDto } from '@portal/entities/libraries'
import { LIBRARIES_API_BASE_PATH, portalRequestJson } from '@portal/utils/requests'

const EMPTY_VERSIONS: string[] = []

type LibraryAvailableVersionsResult = {
  versions: string[]
  isLoading: boolean
  error: Error | null
}

type RemoveLibraryAvailableVersions = () => void

export const libraryAvailableVersionsQueryPrefix = (
  libraryId: Key,
) => [...libraryQueryKey(libraryId), 'available-versions'] as const

const libraryAvailableVersionsQueryKey = (
  libraryId: Key,
  textFilter: string,
) => [
  ...libraryAvailableVersionsQueryPrefix(libraryId),
  textFilter,
] as const

export function useLibraryAvailableVersions(libraryId: Key, textFilter: string): LibraryAvailableVersionsResult {
  const { data, isFetching, error } = useQuery<LibraryAvailableVersionsDto, Error>({
    queryKey: libraryAvailableVersionsQueryKey(libraryId, textFilter),
    queryFn: ({ signal }) => getLibraryAvailableVersions(libraryId, textFilter, signal),
    enabled: !!libraryId,
    keepPreviousData: true,
    // The registry is outside APIHUB and gains versions at any time: reload the list whenever the dialog opens
    refetchOnMount: 'always',
  })

  const versions = useMemo(
    () => data?.versions.map(version => version.version) ?? EMPTY_VERSIONS,
    [data],
  )
  return { versions: versions, isLoading: isFetching, error: error }
}

export function useRemoveLibraryAvailableVersions(libraryId: Key): RemoveLibraryAvailableVersions {
  const queryClient = useQueryClient()
  return useCallback(() => {
    queryClient.removeQueries({ queryKey: libraryAvailableVersionsQueryPrefix(libraryId) })
  }, [queryClient, libraryId])
}

async function getLibraryAvailableVersions(
  libraryId: Key,
  textFilter: string,
  signal?: AbortSignal,
): Promise<LibraryAvailableVersionsDto> {
  const query = new URLSearchParams({
    textFilter: textFilter,
    limit: String(DEFAULT_PAGE_SIZE),
    page: '0',
  })
  return portalRequestJson<LibraryAvailableVersionsDto>(
    `/libraries/${encodeURIComponent(libraryId)}/available-versions?${query}`,
    { method: 'GET' },
    { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true },
    signal,
  )
}
