import { type QueryClient, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { useCallback } from 'react'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

import type { DashboardDto } from '@portal/entities/libraryDashboards'
import { LIBRARIES_API_BASE_PATH, portalRequestJson } from '@portal/utils/requests'

import { dashboardQueryKey, libraryQueryKey } from '../../catalog/catalogQueryKeys'
import { invalidateCatalogQueries } from '../../catalog/invalidateCatalogQueries'
import { getDashboardApiPath } from '../dashboardPaths'

type InvalidateDashboard = (id: Key, options?: { exact?: boolean }) => Promise<void>

export function useDashboard(id: Key): UseQueryResult<DashboardDto, Error> {
  return useQuery<DashboardDto, Error>({
    queryKey: dashboardQueryKey(id),
    queryFn: ({ signal }) =>
      portalRequestJson<DashboardDto>(getDashboardApiPath(id), { method: 'GET' }, {
        basePath: LIBRARIES_API_BASE_PATH,
        suppressGlobalError: true,
      }, signal),
    enabled: !!id,
  })
}

export function useInvalidateDashboard(): InvalidateDashboard {
  const client = useQueryClient()
  return useCallback(
    (id, options) => {
      const queryKey = dashboardQueryKey(id)
      if (options?.exact) {
        return invalidateCatalogQueries(client, { queryKey: queryKey, exact: true })
      }
      return invalidateCatalogQueries(client, {
        queryKey: queryKey,
        predicate: ({ queryKey: key }) => key[2] !== 'publication' && key[2] !== 'publication-pin',
      })
    },
    [client],
  )
}

export async function removeDeletedDashboardQueries(client: QueryClient, id: Key): Promise<void> {
  const filters = [{ queryKey: dashboardQueryKey(id) }, { queryKey: libraryQueryKey(id) }]
  await Promise.all(filters.map(filter => client.cancelQueries(filter)))
  filters.forEach(filter => client.removeQueries(filter))
}
