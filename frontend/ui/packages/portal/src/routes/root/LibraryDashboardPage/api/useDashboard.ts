import type { DashboardDto } from '@portal/entities/libraryDashboards'
import { requestJsonWithError } from '@portal/utils/requestJsonWithError'
import { LIBRARIES_API_BASE_PATH } from '@portal/utils/requests'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { getDashboardApiPath } from '../dashboardPaths'

export function useDashboard(id: string): UseQueryResult<DashboardDto, Error> {
  return useQuery<DashboardDto, Error>({
    queryKey: ['library-dashboard', id],
    queryFn: ({ signal }) =>
      requestJsonWithError<DashboardDto>(getDashboardApiPath(id), { method: 'GET' }, {
        basePath: LIBRARIES_API_BASE_PATH,
      }, signal),
    enabled: !!id,
  })
}
