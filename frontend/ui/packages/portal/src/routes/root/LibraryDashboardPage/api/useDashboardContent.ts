import { useQuery, type UseQueryResult } from '@tanstack/react-query'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

import type { DashboardReferenceTree } from '@portal/entities/libraryDashboards'
import { LIBRARIES_API_BASE_PATH, portalRequestJson } from '@portal/utils/requests'

import { dashboardQueryKey } from '../../catalog/catalogQueryKeys'
import { isMissingDashboardContent } from '../dashboardErrors'
import { getDashboardApiPath } from '../dashboardPaths'

type Content = { references: { references: DashboardReferenceTree[] | null }; jdeps: { jdeps: string } | null }

export function getDashboardContent<K extends keyof Content>(
  id: Key,
  pin: string,
  section: K,
  signal?: AbortSignal,
): Promise<Content[K]>
export async function getDashboardContent(
  id: Key,
  pin: string,
  section: keyof Content,
  signal?: AbortSignal,
): Promise<Content[keyof Content]> {
  const path = `${getDashboardApiPath(id, pin)}/${section}`
  try {
    return await portalRequestJson<Content[typeof section]>(path, { method: 'GET' }, {
      basePath: LIBRARIES_API_BASE_PATH,
      suppressGlobalError: true,
    }, signal)
  } catch (error) {
    if (section === 'jdeps' && isMissingDashboardContent(error)) {
      return null
    }
    throw error
  }
}

export function useDashboardContent<K extends keyof Content>(
  id: Key,
  pin: string,
  section: K,
): UseQueryResult<Content[K], Error> {
  return useQuery<Content[K], Error>({
    queryKey: [...dashboardQueryKey(id), 'version', pin, section],
    queryFn: ({ signal }) => getDashboardContent(id, pin, section, signal),
    enabled: !!id && !!pin,
    retry: false,
  })
}
