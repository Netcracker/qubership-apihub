import type { DashboardVersionDto } from '@portal/entities/libraryDashboards'
import { fetchAllPages } from '@portal/utils/pagination'
import { LIBRARIES_API_BASE_PATH, portalRequestJson } from '@portal/utils/requests'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { getDashboardApiPath } from '../dashboardPaths'

type Filters = { name?: string; status?: DashboardVersionDto['status']; textFilter?: string }

export function getDashboardVersions(
  id: string,
  { name, status, textFilter }: Filters,
  signal?: AbortSignal,
): Promise<DashboardVersionDto[]> {
  const path = getDashboardApiPath(id, name) + (name ? '/revisions' : '/versions')
  return fetchAllPages(async (page, limit) => {
    const query = new URLSearchParams({ limit: String(limit), page: String(page) })
    if (status) {
      query.set('status', status)
    }
    if (textFilter) {
      query.set('textFilter', textFilter)
    }
    const response = await portalRequestJson<
      { versions: DashboardVersionDto[] } | { revisions: DashboardVersionDto[] }
    >(`${path}?${query}`, { method: 'GET' }, { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true }, signal)
    return ('versions' in response ? response.versions : response.revisions).map(item => ({
      ...item,
      labels: item.labels ?? [],
    }))
  }, signal)
}

export function useDashboardVersions(id: string, filters: Filters = {}): UseQueryResult<DashboardVersionDto[], Error> {
  return useQuery<DashboardVersionDto[], Error>({
    queryKey: ['library-dashboard', id, 'versions', filters],
    queryFn: ({ signal }) => getDashboardVersions(id, filters, signal),
    enabled: !!id,
    retry: false,
  })
}

export function useDashboardVersion(id: string, version: string): UseQueryResult<DashboardVersionDto, Error> {
  return useQuery<DashboardVersionDto, Error>({
    queryKey: ['library-dashboard', id, 'version', version],
    queryFn: ({ signal }) =>
      portalRequestJson<DashboardVersionDto>(getDashboardApiPath(id, version), { method: 'GET' }, {
        basePath: LIBRARIES_API_BASE_PATH,
        suppressGlobalError: true,
      }, signal),
    enabled: !!id && !!version,
    retry: false,
  })
}
