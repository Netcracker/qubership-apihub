import type {
  DashboardChange,
  DashboardChangedClass,
  DashboardComparison,
  DashboardComparisonReference,
} from '@portal/entities/libraryDashboards'
import { fetchAllPages } from '@portal/utils/pagination'
import { requestJsonWithError } from '@portal/utils/requestJsonWithError'
import { LIBRARIES_API_BASE_PATH } from '@portal/utils/requests'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { isMissingDashboardContent } from '../dashboardErrors'
import { getDashboardApiPath } from '../dashboardPaths'

type Rows = { references: DashboardComparisonReference; classes: DashboardChangedClass; changes: DashboardChange }
const options = { basePath: LIBRARIES_API_BASE_PATH }

export async function getDashboardSummary(
  id: string,
  pin: string,
  signal?: AbortSignal,
): Promise<DashboardComparison | null> {
  try {
    return await requestJsonWithError<DashboardComparison>(
      `${getDashboardApiPath(id, pin)}/changes/summary`,
      { method: 'GET' },
      options,
      signal,
    )
  } catch (error) {
    if (isMissingDashboardContent(error)) {
      return null
    }
    throw error
  }
}

export function useDashboardSummary(
  id: string,
  pin: string,
  enabled = true,
): UseQueryResult<DashboardComparison | null, Error> {
  return useQuery<DashboardComparison | null, Error>({
    queryKey: ['library-dashboard', id, 'version', pin, 'summary'],
    enabled: !!id && !!pin && enabled,
    queryFn: ({ signal }) => getDashboardSummary(id, pin, signal),
    retry: false,
    staleTime: Infinity,
  })
}

export async function getDashboardChanges<K extends keyof Rows>(
  id: string,
  pin: string,
  key: K,
  classId?: string,
  signal?: AbortSignal,
): Promise<Rows[K][] | null> {
  const sections = {
    references: 'changes/references',
    classes: 'changes',
    changes: `classes/${encodeURIComponent(classId ?? '')}/changes`,
  }
  const path = `${getDashboardApiPath(id, pin)}/${sections[key]}`
  try {
    return await fetchAllPages<Rows[K]>(async (page, limit) => {
      const response = await requestJsonWithError<{ comparison: DashboardComparison } & Record<K, Rows[K][]>>(
        `${path}?limit=${limit}&page=${page}`,
        { method: 'GET' },
        options,
        signal,
      )
      return response[key] ?? []
    }, signal)
  } catch (error) {
    if (isMissingDashboardContent(error)) {
      return null
    }
    throw error
  }
}

export function useDashboardChanges<K extends keyof Rows>(
  id: string,
  pin: string,
  key: K,
  classId?: string,
): UseQueryResult<Rows[K][] | null, Error> {
  return useQuery<Rows[K][] | null, Error>({
    queryKey: [
      'library-dashboard',
      id,
      'version',
      pin,
      key === 'classes' ? 'changed-classes' : `changes-${key}`,
      classId,
    ],
    enabled: !!id && !!pin && (key !== 'changes' || !!classId),
    queryFn: ({ signal }) => getDashboardChanges(id, pin, key, classId, signal),
    retry: false,
    staleTime: Infinity,
  })
}
