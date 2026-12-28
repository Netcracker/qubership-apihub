import { useInfiniteQuery, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

import type {
  DashboardChange,
  DashboardChangedClass,
  DashboardComparison,
  DashboardComparisonReference,
} from '@portal/entities/libraryDashboards'
import { DEFAULT_PAGE_SIZE, fetchAllPages } from '@portal/utils/pagination'
import { LIBRARIES_API_BASE_PATH, portalRequestJson } from '@portal/utils/requests'

import { dashboardQueryKey } from '../../catalog/catalogQueryKeys'
import { isMissingDashboardContent } from '../dashboardErrors'
import { getDashboardApiPath } from '../dashboardPaths'

type Rows = { references: DashboardComparisonReference; classes: DashboardChangedClass; changes: DashboardChange }
type ChangeList = 'classes' | 'references'
type DashboardChangePagesResult<K extends ChangeList> = {
  data: readonly Rows[K][] | null | undefined
  isLoading: boolean
  error: Error | null
  fetchNextPage: () => void
  hasNextPage: boolean | undefined
  isFetchingNextPage: boolean
}
const options = { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true }

export async function getDashboardSummary(
  id: Key,
  pin: string,
  signal?: AbortSignal,
): Promise<DashboardComparison | null> {
  try {
    return await portalRequestJson<DashboardComparison>(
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
  id: Key,
  pin: string,
  enabled = true,
): UseQueryResult<DashboardComparison | null, Error> {
  return useQuery<DashboardComparison | null, Error>({
    queryKey: [...dashboardQueryKey(id), 'version', pin, 'summary'],
    enabled: !!id && !!pin && enabled,
    queryFn: ({ signal }) => getDashboardSummary(id, pin, signal),
    retry: false,
    staleTime: Infinity,
  })
}

export async function getDashboardChangesPage<K extends ChangeList>(
  id: Key,
  pin: string,
  key: K,
  page: number,
  signal?: AbortSignal,
): Promise<Rows[K][] | null> {
  const section = key === 'references' ? 'changes/references' : 'changes'
  try {
    return await requestChangeRows(`${getDashboardApiPath(id, pin)}/${section}`, key, page, DEFAULT_PAGE_SIZE, signal)
  } catch (error) {
    if (isMissingDashboardContent(error)) {
      return null
    }
    throw error
  }
}

export function useDashboardChangePages<K extends ChangeList>(
  id: Key,
  pin: string,
  key: K,
): DashboardChangePagesResult<K> {
  const {
    data: result,
    isInitialLoading: isLoading,
    error,
    fetchNextPage: fetchPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery<
    Rows[K][] | null,
    Error
  >({
    queryKey: [...dashboardQueryKey(id), 'version', pin, key === 'classes' ? 'changed-classes' : 'changes-references'],
    enabled: !!id && !!pin,
    queryFn: ({ pageParam = 0, signal }) => getDashboardChangesPage(id, pin, key, pageParam, signal),
    getNextPageParam: (lastPage, pages) => (lastPage?.length === DEFAULT_PAGE_SIZE ? pages.length : undefined),
    retry: false,
    staleTime: Infinity,
  })
  const fetchNextPage = useCallback(() => {
    void fetchPage({ cancelRefetch: false })
  }, [fetchPage])
  const data = useMemo(() => {
    const pages = result?.pages
    return pages?.[0] === null ? null : pages?.flatMap(page => page ?? [])
  }, [result])

  return {
    data,
    isLoading,
    error,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  }
}

export async function getDashboardChanges(
  id: Key,
  pin: string,
  key: 'changes',
  classId?: string,
  signal?: AbortSignal,
): Promise<DashboardChange[] | null> {
  if (!classId) {
    throw new Error('Class changes require a class ID.')
  }
  const path = `${getDashboardApiPath(id, pin)}/classes/${encodeURIComponent(classId)}/changes`
  try {
    return await fetchAllPages((page, limit) => requestChangeRows(path, key, page, limit, signal), signal)
  } catch (error) {
    if (isMissingDashboardContent(error)) {
      return null
    }
    throw error
  }
}

export function useDashboardChanges(
  id: Key,
  pin: string,
  key: 'changes',
  classId?: string,
): UseQueryResult<DashboardChange[] | null, Error> {
  return useQuery<DashboardChange[] | null, Error>({
    queryKey: [...dashboardQueryKey(id), 'version', pin, 'changes-changes', classId],
    enabled: !!id && !!pin && !!classId,
    queryFn: ({ signal }) => getDashboardChanges(id, pin, key, classId, signal),
    retry: false,
    staleTime: Infinity,
  })
}

async function requestChangeRows<K extends keyof Rows>(
  path: string,
  key: K,
  page: number,
  limit: number,
  signal?: AbortSignal,
): Promise<Rows[K][]> {
  const response = await portalRequestJson<{ comparison: DashboardComparison } & Record<K, Rows[K][] | null>>(
    `${path}?limit=${limit}&page=${page}`,
    { method: 'GET' },
    options,
    signal,
  )
  return response[key] ?? []
}
