import { useQuery } from '@tanstack/react-query'

import type { LibrariesDto, MavenLibraryDto } from '@portal/entities/libraries'
import { fetchAllPages } from '@portal/utils/pagination'
import { requestJsonWithError } from '@portal/utils/requestJsonWithError'
import { LIBRARIES_API_BASE_PATH } from '@portal/utils/requests'

export const COMPARISON_LIBRARIES_QUERY_KEY = ['libraries', 'comparison'] as const
const EMPTY_LIBRARIES: MavenLibraryDto[] = []

type ComparisonLibrariesResult = { libraries: MavenLibraryDto[]; isLoading: boolean; error: Error | null }

export function useComparisonLibraries(): ComparisonLibrariesResult {
  const { data, isLoading, error } = useQuery<MavenLibraryDto[], Error>({
    queryKey: COMPARISON_LIBRARIES_QUERY_KEY,
    queryFn: ({ signal }) => getComparisonLibraries(signal),
  })
  return { libraries: data ?? EMPTY_LIBRARIES, isLoading: isLoading, error: error }
}

async function getComparisonLibraries(signal?: AbortSignal): Promise<MavenLibraryDto[]> {
  return fetchAllPages(async (page, limit) => {
    const result = await requestJsonWithError<LibrariesDto>(
      `/libraries?language=java&limit=${limit}&page=${page}`,
      { method: 'GET' },
      { basePath: LIBRARIES_API_BASE_PATH },
      signal,
    )
    return result.libraries
  }, signal)
}
