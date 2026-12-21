import { useMutation, useQueryClient } from '@tanstack/react-query'

import { LIBRARIES_API_BASE_PATH, portalRequestVoid } from '@portal/utils/requests'
import { useInvalidateLibraries } from '../useLibraries'

type FavoriteResult = { setFavorite: (id: string) => void; isLoading: boolean; id?: string }

export function useCatalogFavorite(favorite: boolean): FavoriteResult {
  const client = useQueryClient()
  const invalidate = useInvalidateLibraries()
  const { mutate, isLoading, variables } = useMutation<void, Error, string>({
    mutationFn: id =>
      portalRequestVoid(`/catalog/favorites/${encodeURIComponent(id)}`, { method: favorite ? 'PUT' : 'DELETE' }, {
        basePath: LIBRARIES_API_BASE_PATH,
      }),
    onSuccess: async (_, id) => {
      await Promise.all([
        invalidate(),
        client.invalidateQueries({ queryKey: ['library', id] }),
        client.invalidateQueries({ queryKey: ['library-dashboard', id], exact: true }),
      ])
    },
  })
  return { setFavorite: mutate, isLoading: isLoading, id: variables }
}
