import { useInfiniteQuery, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

import type { DashboardVersionDto } from '@portal/entities/libraryDashboards'
import { DEFAULT_PAGE_SIZE, fetchAllPages } from '@portal/utils/pagination'
import { LIBRARIES_API_BASE_PATH, portalRequestJson } from '@portal/utils/requests'

import { dashboardQueryKey } from '../../catalog/catalogQueryKeys'
import { getDashboardApiPath } from '../dashboardPaths'

type DashboardVersionFilters = Readonly<{ status?: DashboardVersionDto['status']; textFilter?: string }>
type Filters = DashboardVersionFilters & Readonly<{ name?: string }>
type DashboardVersionPagesResult = {
  data: readonly DashboardVersionDto[] | undefined
  isLoading: boolean
  error: Error | null
  fetchNextPage: () => void
  hasNextPage: boolean | undefined
  isFetchingNextPage: boolean
}

export async function getDashboardVersionsPage(
  id: Key,
  { name, status, textFilter }: Filters,
  page: number,
  signal?: AbortSignal,
): Promise<DashboardVersionDto[]> {
  const path = getDashboardApiPath(id, name) + (name ? '/revisions' : '/versions')
  const query = new URLSearchParams({ limit: String(DEFAULT_PAGE_SIZE), page: String(page) })
  if (status) {
    query.set('status', status)
  }
  if (textFilter) {
    query.set('textFilter', textFilter)
  }
  const response = await portalRequestJson<
    { versions: DashboardVersionDto[] | null } | { revisions: DashboardVersionDto[] | null }
  >(`${path}?${query}`, { method: 'GET' }, { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true }, signal)
  const versions = ('versions' in response ? response.versions : response.revisions) ?? []
  return versions.map(item => ({ ...item, labels: item.labels ?? [] }))
}

export function getDashboardVersions(id: Key, filters: Filters, signal?: AbortSignal): Promise<DashboardVersionDto[]> {
  return fetchAllPages(page => getDashboardVersionsPage(id, filters, page, signal), signal)
}

export function useDashboardVersionPages(id: Key, filters: DashboardVersionFilters = {}): DashboardVersionPagesResult {
  const {
    data: result,
    isInitialLoading: isLoading,
    error,
    fetchNextPage: fetchPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery<
    DashboardVersionDto[],
    Error
  >({
    queryKey: [...dashboardQueryKey(id), 'version-pages', filters],
    queryFn: ({ pageParam = 0, signal }) => getDashboardVersionsPage(id, filters, pageParam, signal),
    getNextPageParam: (lastPage, pages) => (lastPage.length === DEFAULT_PAGE_SIZE ? pages.length : undefined),
    enabled: !!id,
    retry: false,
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

export function useDashboardVersions(id: Key, filters: Filters = {}): UseQueryResult<DashboardVersionDto[], Error> {
  return useQuery<DashboardVersionDto[], Error>({
    queryKey: [...dashboardQueryKey(id), 'versions', filters],
    queryFn: ({ signal }) => getDashboardVersions(id, filters, signal),
    enabled: !!id,
    retry: false,
  })
}

export async function getLatestDashboardVersion(
  id: Key,
  signal?: AbortSignal,
): Promise<DashboardVersionDto | undefined> {
  const { versions } = await portalRequestJson<{ versions: DashboardVersionDto[] | null }>(
    `${getDashboardApiPath(id)}/versions?limit=1&page=0`,
    { method: 'GET' },
    { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true },
    signal,
  )
  const [latest] = versions ?? []
  return latest && { ...latest, labels: latest.labels ?? [] }
}

export function useLatestDashboardVersion(id: Key): UseQueryResult<DashboardVersionDto | undefined, Error> {
  return useQuery<DashboardVersionDto | null, Error, DashboardVersionDto | undefined>({
    queryKey: [...dashboardQueryKey(id), 'latest-version'],
    // React Query requires a defined value when a fetch succeeds.
    queryFn: async ({ signal }) => (await getLatestDashboardVersion(id, signal)) ?? null,
    select: latest => latest ?? undefined,
    enabled: !!id,
    retry: false,
  })
}

export function useDashboardVersion(id: Key, version: string): UseQueryResult<DashboardVersionDto, Error> {
  return useQuery<DashboardVersionDto, Error>({
    queryKey: [...dashboardQueryKey(id), 'version', version],
    queryFn: async ({ signal }) => {
      const data = await portalRequestJson<DashboardVersionDto>(getDashboardApiPath(id, version), { method: 'GET' }, {
        basePath: LIBRARIES_API_BASE_PATH,
        suppressGlobalError: true,
      }, signal)
      return { ...data, labels: data.labels ?? [] }
    },
    enabled: !!id && !!version,
    retry: false,
  })
}
