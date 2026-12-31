import { type QueryKey, useQueryClient } from '@tanstack/react-query'

// React Query v4 reports both refresh and next-page failures as refetch errors.
// The query keeps the fetch direction after the request fails.
export function useLibraryNextPageError(queryKey: QueryKey, error: Error | null): boolean {
  const client = useQueryClient()
  return !!error && client.getQueryState(queryKey)?.fetchMeta?.fetchMore?.direction === 'forward'
}
