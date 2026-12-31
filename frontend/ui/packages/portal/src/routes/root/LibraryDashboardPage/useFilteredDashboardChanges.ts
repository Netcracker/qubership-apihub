import { type RefObject, useEffect, useRef } from 'react'
import { useOutletContext } from 'react-router'

import type { ChangeSeverity } from '@netcracker/qubership-apihub-ui-shared/entities/change-severities'
import { useIntersectionObserver } from '@netcracker/qubership-apihub-ui-shared/hooks/common/useIntersectionObserver'

import type { DashboardVersionDto } from '@portal/entities/libraryDashboards'

import { type ChangeList, useDashboardChangePages } from './api/useDashboardChanges'
import { matchesDashboardChange, shouldFetchMoreFilteredRows } from './dashboardSources'

type ChangePages<K extends ChangeList> = ReturnType<typeof useDashboardChangePages<K>>
type FilteredDashboardChanges<K extends ChangeList> =
  & Pick<
    ChangePages<K>,
    'data' | 'error' | 'isLoading' | 'isFetching' | 'retry'
  >
  & {
    rows: NonNullable<ChangePages<K>['data']>
    sentinel: RefObject<HTMLDivElement>
    canLoadMore: boolean | undefined
  }

export function useFilteredDashboardChanges<K extends ChangeList>(
  key: K,
  search: string,
  filters: readonly ChangeSeverity[],
): FilteredDashboardChanges<K> {
  const { dashboardId, version } = useOutletContext<DashboardVersionDto>()
  const { data, error, isLoading, isFetching, retry, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useDashboardChangePages(dashboardId, version, key)
  const rows = data?.filter(row => matchesDashboardChange(row, search, filters)) ?? []
  const filteredCount = rows.length
  const sentinel = useRef<HTMLDivElement>(null)
  const canLoadMore = !error && hasNextPage
  const shouldFetchMore = shouldFetchMoreFilteredRows({ filteredCount, hasNextPage, isFetchingNextPage, error })
  useIntersectionObserver(sentinel, isFetchingNextPage, canLoadMore && filteredCount > 0, fetchNextPage)
  useEffect(() => {
    if (shouldFetchMore) {
      fetchNextPage()
    }
  }, [shouldFetchMore, fetchNextPage, data?.length])

  return { data, error, isLoading, isFetching, retry, rows, sentinel, canLoadMore }
}
