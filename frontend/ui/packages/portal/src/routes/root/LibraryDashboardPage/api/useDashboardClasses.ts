import { useQuery, type UseQueryResult } from '@tanstack/react-query'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

import type { DashboardClass, DashboardClassDetails } from '@portal/entities/libraryDashboards'
import { DEFAULT_PAGE_SIZE, fetchAllPages } from '@portal/utils/pagination'
import { LIBRARIES_API_BASE_PATH, portalRequestJson } from '@portal/utils/requests'

import { dashboardQueryKey } from '../../catalog/catalogQueryKeys'
import { getDashboardApiPath } from '../dashboardPaths'
import { getClassQuery, normalizeSource } from '../dashboardSources'
import { type DashboardPagesResult, useDashboardPages } from './useDashboardPages'

export function useDashboardClassPages(
  id: Key,
  pin: string,
  usedOnly: boolean,
): DashboardPagesResult<readonly DashboardClass[]> {
  const path = `${getDashboardApiPath(id, pin)}/classes`
  return useDashboardPages({
    queryKey: [...dashboardQueryKey(id), 'version', pin, 'classes', usedOnly],
    enabled: !!id && !!pin,
    fetchPage: (page, signal) => getDashboardClassPage(path, usedOnly, page, DEFAULT_PAGE_SIZE, signal),
  })
}

export function useDashboardClassDetails(
  id: Key,
  pin: string,
  usedOnly: boolean,
  classId: string,
): UseQueryResult<DashboardClassDetails[], Error> {
  const path = `${getDashboardApiPath(id, pin)}/classes/${encodeURIComponent(classId)}`
  return useQuery<DashboardClassDetails[], Error>({
    queryKey: [...dashboardQueryKey(id), 'version', pin, 'classes', classId, usedOnly],
    enabled: !!id && !!pin && !!classId,
    retry: false,
    queryFn: ({ signal }) =>
      fetchAllPages(
        (page, limit) => getDashboardClassPage<DashboardClassDetails>(path, usedOnly, page, limit, signal),
        signal,
      ),
  })
}

async function getDashboardClassPage<T extends DashboardClass>(
  path: string,
  usedOnly: boolean,
  page: number,
  limit: number,
  signal?: AbortSignal,
): Promise<T[]> {
  const result = await portalRequestJson<{ classes: T[] | null }>(
    `${path}?${getClassQuery(page, limit, usedOnly)}`,
    { method: 'GET' },
    { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true },
    signal,
  )
  return (result.classes ?? []).map(normalizeSource)
}
