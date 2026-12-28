import { useMutation, useQueryClient } from '@tanstack/react-query'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

import { LIBRARIES_API_BASE_PATH, portalRequestVoid } from '@portal/utils/requests'

import { useInvalidateLibraries } from '../useLibraries'
import { dashboardQueryKey, libraryQueryKey } from './catalogQueryKeys'
import { invalidateCatalogQueries } from './invalidateCatalogQueries'

type FavoriteResult = { setFavorite: (id: Key) => void; isLoading: boolean; id?: Key }

export function useCatalogFavorite(favorite: boolean): FavoriteResult {
  const client = useQueryClient()
  const invalidate = useInvalidateLibraries()
  const { mutate, isLoading, variables } = useMutation<void, Error, Key>({
    mutationFn: id =>
      portalRequestVoid(`/catalog/favorites/${encodeURIComponent(id)}`, { method: favorite ? 'PUT' : 'DELETE' }, {
        basePath: LIBRARIES_API_BASE_PATH,
      }),
    onSuccess: async (_, id) => {
      await Promise.all([
        invalidate(),
        invalidateCatalogQueries(client, { queryKey: libraryQueryKey(id), exact: true }),
        invalidateCatalogQueries(client, { queryKey: dashboardQueryKey(id), exact: true }),
      ])
    },
  })
  return { setFavorite: mutate, isLoading: isLoading, id: variables }
}
