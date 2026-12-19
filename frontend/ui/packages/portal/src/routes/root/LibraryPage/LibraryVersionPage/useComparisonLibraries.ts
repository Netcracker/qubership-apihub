import { useQuery } from '@tanstack/react-query'

import {
  CatalogItemKinds,
  type CatalogItemsDto,
  type LibraryCatalogItem,
  toLibraryCatalogItems,
} from '@portal/entities/libraries'
import { fetchAllPages } from '@portal/utils/pagination'
import { requestJsonWithError } from '@portal/utils/requestJsonWithError'
import { LIBRARIES_API_BASE_PATH } from '@portal/utils/requests'

export const COMPARISON_LIBRARIES_QUERY_KEY = ['libraries', 'comparison'] as const
const EMPTY_LIBRARIES: LibraryCatalogItem[] = []

type ComparisonLibrariesResult = { libraries: LibraryCatalogItem[]; isLoading: boolean; error: Error | null }

export function useComparisonLibraries(): ComparisonLibrariesResult {
  const { data, isLoading, error } = useQuery<LibraryCatalogItem[], Error>({
    queryKey: COMPARISON_LIBRARIES_QUERY_KEY,
    queryFn: ({ signal }) => getComparisonLibraries(signal),
  })
  return { libraries: data ?? EMPTY_LIBRARIES, isLoading: isLoading, error: error }
}

async function getComparisonLibraries(signal?: AbortSignal): Promise<LibraryCatalogItem[]> {
  const items = await fetchAllPages(async (page, limit) => {
    const result = await requestJsonWithError<CatalogItemsDto>(
      `/catalog?kind=${CatalogItemKinds.LIBRARY}&language=java&limit=${limit}&page=${page}`,
      { method: 'GET' },
      { basePath: LIBRARIES_API_BASE_PATH },
      signal,
    )
    return result.items
  }, signal)
  return toLibraryCatalogItems(items)
}
