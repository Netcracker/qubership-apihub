import { type JavaClassSearchResultsDto, type JavaClassSearchResultDto } from '@portal/entities/libraries'
import { type LibraryGlobalSearchOptions, useLibraryGlobalSearch } from './libraryGlobalSearch'

export function useJavaClassesGlobalSearch(options: LibraryGlobalSearchOptions): Omit<
  ReturnType<typeof useLibraryGlobalSearch<JavaClassSearchResultsDto, JavaClassSearchResultDto>>,
  'items'
> & { classes: JavaClassSearchResultDto[] } {
  const { items, ...query } = useLibraryGlobalSearch<JavaClassSearchResultsDto, JavaClassSearchResultDto>(options, {
    queryKey: 'java-classes-global-search',
    path: '/catalog/search/classes',
    pageSize: page => page.classes.length,
    toItems: toSearchItems,
  })
  return { ...query, classes: items }
}

function toSearchItems(page: JavaClassSearchResultsDto): JavaClassSearchResultDto[] {
  return page.classes
}
