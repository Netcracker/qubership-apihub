import type { DashboardDto } from '@portal/entities/libraryDashboards'
import { LIBRARIES_API_BASE_PATH, portalRequestJson } from '@portal/utils/requests'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { getDashboardApiPath } from '../dashboardPaths'

export function useDashboard(id: string): UseQueryResult<DashboardDto, Error> {
  return useQuery<DashboardDto, Error>({
    queryKey: ['library-dashboard', id],
    queryFn: ({ signal }) =>
      portalRequestJson<DashboardDto>(getDashboardApiPath(id), { method: 'GET' }, {
        basePath: LIBRARIES_API_BASE_PATH,
        suppressGlobalError: true,
      }, signal),
    enabled: !!id,
  })
}
