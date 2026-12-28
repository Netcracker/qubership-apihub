import type { DashboardReferenceTree } from '@portal/entities/libraryDashboards'
import { LIBRARIES_API_BASE_PATH, portalRequestJson } from '@portal/utils/requests'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { getDashboardApiPath } from '../dashboardPaths'

type Content = { references: { references: DashboardReferenceTree[] | null }; jdeps: { jdeps: string } }

export function useDashboardContent<K extends keyof Content>(
  id: string,
  pin: string,
  section: K,
): UseQueryResult<Content[K], Error> {
  return useQuery<Content[K], Error>({
    queryKey: ['library-dashboard', id, 'version', pin, section],
    queryFn: ({ signal }) =>
      portalRequestJson<Content[K]>(`${getDashboardApiPath(id, pin)}/${section}`, { method: 'GET' }, {
        basePath: LIBRARIES_API_BASE_PATH,
        suppressGlobalError: true,
      }, signal),
    enabled: !!id && !!pin,
    retry: false,
  })
}
