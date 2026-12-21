import type { DashboardClass, DashboardClassDetails } from '@portal/entities/libraryDashboards'
import { fetchAllPages } from '@portal/utils/pagination'
import { requestJsonWithError } from '@portal/utils/requestJsonWithError'
import { LIBRARIES_API_BASE_PATH } from '@portal/utils/requests'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { getDashboardApiPath } from '../dashboardPaths'
import { getClassQuery, normalizeSource } from '../dashboardSources'

export function useDashboardClasses(
  id: string,
  pin: string,
  usedOnly: boolean,
  classId: string,
): UseQueryResult<DashboardClassDetails[], Error>
export function useDashboardClasses(id: string, pin: string, usedOnly: boolean): UseQueryResult<DashboardClass[], Error>
export function useDashboardClasses(
  id: string,
  pin: string,
  usedOnly: boolean,
  classId?: string,
): UseQueryResult<DashboardClass[], Error> {
  const path = `${getDashboardApiPath(id, pin)}/classes${classId ? `/${encodeURIComponent(classId)}` : ''}`
  return useQuery<DashboardClass[], Error>({
    queryKey: ['library-dashboard', id, 'version', pin, 'classes', classId, usedOnly],
    enabled: !!id && !!pin,
    retry: false,
    queryFn: ({ signal }) =>
      fetchAllPages(async (page, limit) => {
        const result = await requestJsonWithError<{ classes: DashboardClass[] }>(
          `${path}?${getClassQuery(page, limit, usedOnly)}`,
          { method: 'GET' },
          { basePath: LIBRARIES_API_BASE_PATH },
          signal,
        )
        return (result.classes ?? []).map(normalizeSource)
      }, signal),
  })
}
