import { CatalogItemKinds, type CatalogItemsDto, type LibrarySearchResultDto, toLibrarySearchResults } from '@portal/entities/libraries'
import { type LibraryGlobalSearchOptions, useLibraryGlobalSearch } from './libraryGlobalSearch'

export function useLibrariesGlobalSearch(options: LibraryGlobalSearchOptions): Omit<
  ReturnType<typeof useLibraryGlobalSearch<CatalogItemsDto, LibrarySearchResultDto>>,
  'items'
> & { libraries: LibrarySearchResultDto[] } {
  const { items, ...query } = useLibraryGlobalSearch<CatalogItemsDto, LibrarySearchResultDto>(options, {
    queryKey: 'libraries-global-search',
    path: '/catalog/search',
    kind: CatalogItemKinds.LIBRARY,
    pageSize: page => page.items.length,
    toItems: toSearchItems,
  })
  return { ...query, libraries: items }
}

function toSearchItems(page: CatalogItemsDto): LibrarySearchResultDto[] {
  return toLibrarySearchResults(page.items)
}
