import { useQuery, type UseQueryResult } from '@tanstack/react-query'

import { STATUS_REFETCH_INTERVAL } from '@netcracker/qubership-apihub-ui-shared/utils/requests'

import {
  type DashboardBuildStatusDto,
  type LibraryBuildStatusDto,
  LibraryBuildStatuses,
} from '@portal/entities/libraries'
import { requestJsonWithError } from '@portal/utils/requestJsonWithError'
import { LIBRARIES_API_BASE_PATH } from '@portal/utils/requests'

type Build = LibraryBuildStatusDto | DashboardBuildStatusDto

export function useCatalogBuildStatus<T extends Build>(
  id: string,
  buildId: string | undefined,
  key: string,
  select: (build: Build) => T,
): UseQueryResult<T, Error> {
  return useQuery<T, Error>({
    queryKey: [key, id, buildId],
    enabled: !!id && !!buildId,
    cacheTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const build = await requestJsonWithError<Build>(
        `/builds/${encodeURIComponent(buildId!)}/status`,
        { method: 'GET' },
        { basePath: LIBRARIES_API_BASE_PATH },
        signal,
      )
      if (build.buildId !== buildId) {
        throw new Error('Unexpected build ID.')
      }
      return select(build)
    },
    refetchInterval: (data, query) => (
      query.state.status !== 'error' &&
        (data?.status === LibraryBuildStatuses.NOT_STARTED || data?.status === LibraryBuildStatuses.RUNNING)
        ? STATUS_REFETCH_INTERVAL
        : false
    ),
  })
}
