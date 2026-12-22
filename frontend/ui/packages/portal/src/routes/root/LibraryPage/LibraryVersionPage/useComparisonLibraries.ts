import { useQuery } from '@tanstack/react-query'

import { COMPARISON_LIBRARIES_QUERY_KEY } from '@portal/routes/root/LibraryPage/libraryQueryKeys'
import {
  CatalogItemKinds,
  type CatalogItemsDto,
  type LibraryCatalogItem,
  LibraryLanguages,
  toLibraryCatalogItems,
} from '@portal/entities/libraries'
import { fetchAllPages } from '@portal/utils/pagination'
import { LIBRARIES_API_BASE_PATH, portalRequestJson } from '@portal/utils/requests'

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
    const result = await portalRequestJson<CatalogItemsDto>(
      `/catalog?kind=${CatalogItemKinds.LIBRARY}&language=${LibraryLanguages.JAVA}&limit=${limit}&page=${page}`,
      { method: 'GET' },
      { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true },
      signal,
    )
    return result.items
  }, signal)
  return toLibraryCatalogItems(items)
}
