import { useInfiniteQuery, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

import type { DashboardClass, DashboardClassDetails } from '@portal/entities/libraryDashboards'
import { DEFAULT_PAGE_SIZE, fetchAllPages } from '@portal/utils/pagination'
import { LIBRARIES_API_BASE_PATH, portalRequestJson } from '@portal/utils/requests'

import { dashboardQueryKey } from '../../catalog/catalogQueryKeys'
import { getDashboardApiPath } from '../dashboardPaths'
import { getClassQuery, normalizeSource } from '../dashboardSources'

type DashboardClassPagesResult = {
  data: readonly DashboardClass[] | undefined
  isLoading: boolean
  error: Error | null
  fetchNextPage: () => void
  hasNextPage: boolean | undefined
  isFetchingNextPage: boolean
}

export function useDashboardClassPages(id: Key, pin: string, usedOnly: boolean): DashboardClassPagesResult {
  const path = `${getDashboardApiPath(id, pin)}/classes`
  const {
    data: result,
    isInitialLoading: isLoading,
    error,
    fetchNextPage: fetchPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery<
    DashboardClass[],
    Error
  >({
    queryKey: [...dashboardQueryKey(id), 'version', pin, 'classes', usedOnly],
    enabled: !!id && !!pin,
    retry: false,
    queryFn: ({ pageParam = 0, signal }) => getDashboardClassPage(path, usedOnly, pageParam, DEFAULT_PAGE_SIZE, signal),
    getNextPageParam: (lastPage, pages) => (lastPage.length === DEFAULT_PAGE_SIZE ? pages.length : undefined),
  })
  const fetchNextPage = useCallback(() => {
    void fetchPage({ cancelRefetch: false })
  }, [fetchPage])
  const data = useMemo(() => result?.pages.flat(), [result])

  return {
    data,
    isLoading,
    error,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  }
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
