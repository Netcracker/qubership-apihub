import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

import type { MavenLibraryCreateDto, MavenLibraryDto, MavenLibraryUpdateDto } from '@portal/entities/libraries'
import { COMPARISON_LIBRARIES_QUERY_KEY, libraryQueryKey } from '@portal/routes/root/LibraryPage/libraryQueryKeys'
import { useInvalidateLibraryActivityHistory } from '@portal/routes/root/LibraryPage/useLibraryActivityHistory'
import { LIBRARIES_API_BASE_PATH, portalRequestJson, portalRequestVoid } from '@portal/utils/requests'
import { useInvalidateLibraries } from './useLibraries'

type LibraryResult = {
  library: MavenLibraryDto | undefined
  isLoading: boolean
  error: Error | null
}

type CreateLibrary = (value: MavenLibraryCreateDto) => void
type UpdateLibrary = (value: MavenLibraryUpdateDto) => void
type DeleteLibrary = () => void
type FavorLibrary = (libraryId: Key) => void
type DisfavorLibrary = (libraryId: Key) => void
type InvalidateLibrary = (libraryId: Key) => Promise<void>

type FavorLibraryResult = {
  favorLibrary: FavorLibrary
  isLoading: boolean
  libraryId: Key | undefined
}

type DisfavorLibraryResult = {
  disfavorLibrary: DisfavorLibrary
  isLoading: boolean
  libraryId: Key | undefined
}

type UpdateLibraryResult = {
  updateLibrary: UpdateLibrary
  isLoading: boolean
  isSuccess: boolean
  error: Error | null
}

type DeleteLibraryResult = {
  deleteLibrary: DeleteLibrary
  isLoading: boolean
  isSuccess: boolean
  error: Error | null
}

type CreateLibraryResult = {
  createLibrary: CreateLibrary
  isLoading: boolean
  library: MavenLibraryDto | undefined
  error: Error | null
  clearError: () => void
}

const selectLibrary = (data: MavenLibraryDto): MavenLibraryDto => ({
  ...data,
  permissions: data.permissions ?? [],
})

export function useLibrary(libraryId: Key | undefined): LibraryResult {
  const { data, isInitialLoading, error } = useQuery<MavenLibraryDto, Error>({
    queryKey: libraryQueryKey(libraryId),
    select: selectLibrary,
    queryFn: ({ signal }) => getLibrary(libraryId!, signal),
    enabled: !!libraryId,
  })

  return {
    library: data,
    isLoading: isInitialLoading,
    error: error,
  }
}

// Create and update responses carry no permissions (only GET /libraries/{libraryId} returns them), so the library
// is refetched instead of cached from the response.
export function useCreateLibrary(): CreateLibraryResult {
  const invalidateLibrary = useInvalidateLibrary()
  const invalidateActivityHistory = useInvalidateLibraryActivityHistory()
  const invalidateLibraries = useInvalidateLibraries()
  const { mutate, data, isLoading, error, reset } = useMutation<MavenLibraryDto, Error, MavenLibraryCreateDto>({
    mutationFn: createLibrary,
    onSuccess: async library => {
      await Promise.all([
        invalidateLibraries(),
        invalidateLibrary(library.libraryId),
        invalidateActivityHistory(library.libraryId),
      ])
    },
  })

  return { createLibrary: mutate, isLoading: isLoading, library: data, error: error, clearError: reset }
}

export function useUpdateLibrary(libraryId: Key): UpdateLibraryResult {
  const invalidateLibrary = useInvalidateLibrary()
  const invalidateActivityHistory = useInvalidateLibraryActivityHistory()
  const invalidateLibraries = useInvalidateLibraries()
  const { mutate, isLoading, isSuccess, error } = useMutation<MavenLibraryDto, Error, MavenLibraryUpdateDto>({
    mutationFn: value => updateLibrary(libraryId, value),
    onSuccess: async () => {
      await Promise.all([invalidateLibraries(), invalidateLibrary(libraryId), invalidateActivityHistory(libraryId)])
    },
  })
  return { updateLibrary: mutate, isLoading: isLoading, isSuccess: isSuccess, error: error }
}

export function useDeleteLibrary(libraryId: Key): DeleteLibraryResult {
  const client = useQueryClient()
  const invalidateLibraries = useInvalidateLibraries()
  const { mutate, isLoading, isSuccess, error } = useMutation<void, Error>({
    mutationFn: () => deleteLibrary(libraryId),
    onSuccess: async () => {
      removeDeletedLibraryQueries(client, libraryId)
      await Promise.all([
        invalidateLibraries(),
        client.invalidateQueries({ queryKey: COMPARISON_LIBRARIES_QUERY_KEY }),
      ])
    },
  })
  return { deleteLibrary: mutate, isLoading: isLoading, isSuccess: isSuccess, error: error }
}

export function useFavorLibrary(): FavorLibraryResult {
  const invalidateLibrary = useInvalidateLibrary()
  const invalidateLibraries = useInvalidateLibraries()
  const { mutate, isLoading, variables } = useMutation<void, Error, Key>({
    mutationFn: favorLibrary,
    onSuccess: async (_, libraryId) => {
      await Promise.all([
        invalidateLibraries(),
        invalidateLibrary(libraryId),
      ])
    },
  })
  return { favorLibrary: mutate, isLoading: isLoading, libraryId: variables }
}

export function useDisfavorLibrary(): DisfavorLibraryResult {
  const invalidateLibrary = useInvalidateLibrary()
  const invalidateLibraries = useInvalidateLibraries()
  const { mutate, isLoading, variables } = useMutation<void, Error, Key>({
    mutationFn: disfavorLibrary,
    onSuccess: async (_, libraryId) => {
      await Promise.all([
        invalidateLibraries(),
        invalidateLibrary(libraryId),
      ])
    },
  })
  return { disfavorLibrary: mutate, isLoading: isLoading, libraryId: variables }
}

export function useInvalidateLibrary(): InvalidateLibrary {
  const queryClient = useQueryClient()
  return useCallback(async libraryId => {
    await queryClient.invalidateQueries({ queryKey: libraryQueryKey(libraryId), exact: true })
    queryClient.removeQueries({ queryKey: libraryQueryKey(libraryId), exact: true, type: 'inactive' })
  }, [queryClient])
}

export function removeDeletedLibraryQueries(client: QueryClient, libraryId: Key): void {
  client.removeQueries({ queryKey: libraryQueryKey(libraryId) })
}

async function favorLibrary(libraryId: Key): Promise<void> {
  return portalRequestVoid(`/catalog/favorites/${encodeURIComponent(libraryId)}`, { method: 'PUT' }, {
    basePath: LIBRARIES_API_BASE_PATH,
  })
}

async function disfavorLibrary(libraryId: Key): Promise<void> {
  return portalRequestVoid(
    `/catalog/favorites/${encodeURIComponent(libraryId)}`,
    { method: 'DELETE' },
    { basePath: LIBRARIES_API_BASE_PATH },
  )
}

async function createLibrary(value: MavenLibraryCreateDto): Promise<MavenLibraryDto> {
  return portalRequestJson<MavenLibraryDto>('/libraries', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(value),
  }, { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true })
}

async function updateLibrary(libraryId: Key, value: MavenLibraryUpdateDto): Promise<MavenLibraryDto> {
  return portalRequestJson<MavenLibraryDto>(`/libraries/${encodeURIComponent(libraryId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(value),
  }, { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true })
}

async function deleteLibrary(libraryId: Key): Promise<void> {
  return portalRequestVoid(`/libraries/${encodeURIComponent(libraryId)}`, { method: 'DELETE' }, {
    basePath: LIBRARIES_API_BASE_PATH,
    suppressGlobalError: true,
  })
}

async function getLibrary(libraryId: Key, signal?: AbortSignal): Promise<MavenLibraryDto> {
  return portalRequestJson<MavenLibraryDto>(
    `/libraries/${encodeURIComponent(libraryId)}`,
    {
      method: 'GET',
    },
    { basePath: LIBRARIES_API_BASE_PATH, ignoreNotFound: true, suppressGlobalError: true },
    signal,
  )
}
