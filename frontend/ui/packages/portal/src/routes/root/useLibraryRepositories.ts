import { useQuery } from '@tanstack/react-query'

import type { LibraryRegistriesDto, LibraryRepositoriesDto, LibraryRepository } from '@portal/entities/libraries'
import { requestJsonWithError } from '@portal/utils/requestJsonWithError'
import { LIBRARIES_API_BASE_PATH } from '@portal/utils/requests'

type LibraryRepositoriesResult = {
  repositories: LibraryRepository[]
  isLoading: boolean
  error: Error | null
}

export function useLibraryRepositories(): LibraryRepositoriesResult {
  const { data, isFetching, isLoading, error } = useQuery<LibraryRepository[], Error>({
    queryKey: ['library-repositories'],
    queryFn: ({ signal }) => getLibraryRepositories(signal),
    refetchOnMount: 'always',
  })

  // A first request paused offline is not fetching yet, but it has no data: the form must not settle on an empty list.
  return { repositories: data ?? [], isLoading: isFetching || isLoading, error: error }
}

async function getLibraryRepositories(signal?: AbortSignal): Promise<LibraryRepository[]> {
  const { registries } = await requestJsonWithError<LibraryRegistriesDto>(
    '/registries',
    { method: 'GET' },
    { basePath: LIBRARIES_API_BASE_PATH },
    signal,
  )
  const repositories = await Promise.all(registries.map(async registry => {
    const { repositories } = await requestJsonWithError<LibraryRepositoriesDto>(
      `/registries/${encodeURIComponent(registry.registryId)}/repositories`,
      { method: 'GET' },
      { basePath: LIBRARIES_API_BASE_PATH },
      signal,
    )
    return repositories.map(repository => ({ ...repository, registryName: registry.name ?? registry.registryId }))
  }))
  return repositories.flat()
}
