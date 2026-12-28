import type { QueryClient, QueryFilters, QueryKey } from '@tanstack/react-query'

type CatalogQueryFilters = Pick<QueryFilters, 'exact' | 'predicate'> & { queryKey: QueryKey }

export function invalidateCatalogQueries(
  client: QueryClient,
  filters: CatalogQueryFilters,
): Promise<void> {
  // Inactive queries can keep serving old data when refetchOnMount is disabled.
  client.removeQueries({ ...filters, type: 'inactive' })
  return client.invalidateQueries(filters)
}
