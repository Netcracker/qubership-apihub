import { type QueryKey, useQuery, type UseQueryResult } from '@tanstack/react-query'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { STATUS_REFETCH_INTERVAL } from '@netcracker/qubership-apihub-ui-shared/utils/requests'

import {
  type DashboardBuildStatusDto,
  type LibraryBuildStatusDto,
  LibraryBuildStatuses,
} from '@portal/entities/libraries'
import { LIBRARIES_API_BASE_PATH, portalRequestJson } from '@portal/utils/requests'

type Build = LibraryBuildStatusDto | DashboardBuildStatusDto

export function useCatalogBuildStatus<T extends Build>(
  id: Key,
  buildId: string | undefined,
  key: string | QueryKey,
  parse: (build: Build) => T,
): UseQueryResult<T, Error> {
  const queryKey = typeof key === 'string' ? [key, id, buildId] : key
  return useQuery<T, Error>({
    queryKey: queryKey,
    enabled: !!id && !!buildId,
    cacheTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const build = await portalRequestJson<Build>(
        `/builds/${encodeURIComponent(buildId!)}/status`,
        { method: 'GET' },
        { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true },
        signal,
      )
      if (build.buildId !== buildId) {
        throw new Error('Unexpected build ID.')
      }
      return parse(build)
    },
    refetchInterval: (data, query) => (
      query.state.status === 'success' &&
        (data?.status === LibraryBuildStatuses.NOT_STARTED || data?.status === LibraryBuildStatuses.RUNNING)
        ? STATUS_REFETCH_INTERVAL
        : false
    ),
  })
}
