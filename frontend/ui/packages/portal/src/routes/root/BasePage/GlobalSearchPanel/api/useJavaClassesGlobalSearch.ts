import { type JavaClassSearchResultDto, type JavaClassSearchResultsDto } from '@portal/entities/libraries'
import {
  type JavaClassesGlobalSearchOptions,
  useLibraryGlobalSearch,
} from '@portal/routes/root/BasePage/GlobalSearchPanel/api/libraryGlobalSearch'

export function useJavaClassesGlobalSearch(options: JavaClassesGlobalSearchOptions):
  & Omit<
    ReturnType<typeof useLibraryGlobalSearch<JavaClassSearchResultsDto, JavaClassSearchResultDto>>,
    'items'
  >
  & { classes: JavaClassSearchResultDto[] }
{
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
