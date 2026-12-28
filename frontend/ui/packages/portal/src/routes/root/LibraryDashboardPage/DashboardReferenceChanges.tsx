import {
  Alert,
  Box,
  Link,
  styled,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
} from '@mui/material'
import { type FC, useEffect, useRef } from 'react'
import { Link as RouterLink, useOutletContext } from 'react-router'

import { Changes } from '@netcracker/qubership-apihub-ui-shared/components/Changes'
import { CustomChip } from '@netcracker/qubership-apihub-ui-shared/components/CustomChip'
import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { CONTENT_PLACEHOLDER_AREA, Placeholder } from '@netcracker/qubership-apihub-ui-shared/components/Placeholder'
import type { ChangeSeverity } from '@netcracker/qubership-apihub-ui-shared/entities/change-severities'
import { useIntersectionObserver } from '@netcracker/qubership-apihub-ui-shared/hooks/common/useIntersectionObserver'
import { DashboardIcon } from '@netcracker/qubership-apihub-ui-shared/icons/DashboardIcon'
import { LayersIcon } from '@netcracker/qubership-apihub-ui-shared/icons/LayersIcon'

import type { DashboardVersionDto } from '@portal/entities/libraryDashboards'

import { getCatalogError } from '../catalog/catalogErrors'
import { getLibraryVersionPath } from '../LibraryPage/LibraryVersionPage/libraryVersion'
import { useDashboardChangePages } from './api/useDashboardChanges'
import { getDashboardPath } from './dashboardPaths'
import { getSourceKey, matchesDashboardChange, shouldFetchMoreFilteredRows } from './dashboardSources'

export const DashboardReferenceChanges: FC<{ search: string; filters: readonly ChangeSeverity[] }> = (
  { search, filters },
) => {
  const { dashboardId, version } = useOutletContext<DashboardVersionDto>()
  const { data, error, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useDashboardChangePages(
    dashboardId,
    version,
    'references',
  )
  const rows = data?.filter(row => matchesDashboardChange(row, search, filters)) ?? []
  const filteredCount = rows.length
  const sentinel = useRef<HTMLDivElement>(null)
  const canLoadMore = !error && hasNextPage
  const shouldFetchMore = shouldFetchMoreFilteredRows({
    filteredCount,
    hasNextPage,
    isFetchingNextPage,
    error,
  })
  useIntersectionObserver(sentinel, isFetchingNextPage, canLoadMore && filteredCount > 0, fetchNextPage)
  useEffect(() => {
    if (shouldFetchMore) {
      fetchNextPage()
    }
  }, [shouldFetchMore, fetchNextPage, data?.length])

  if (isLoading || (filteredCount === 0 && canLoadMore)) {
    return <LoadingIndicator />
  }
  if (!error && filteredCount === 0) {
    const emptyMessage = data?.length ? 'No changes match your filters.' : 'No changed references.'
    return (
      <Placeholder
        area={CONTENT_PLACEHOLDER_AREA}
        invisible={false}
        message={data ? emptyMessage : 'No comparison for this revision.'}
      />
    )
  }
  return (
    <Box display="flex" flexDirection="column" minHeight={0}>
      {error && <Alert severity="error">{getCatalogError(error, 'comparison')}</Alert>}
      {filteredCount > 0 && (
        <TableContainer>
          <Table stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell>Reference</TableCell>
                <TableCell>Paths</TableCell>
                <TableCell>Severity</TableCell>
                <TableCell>Change types</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map(row => {
                const targetVersion = row.version || row.previousVersion
                return (
                  <TableRow hover key={getSourceKey(row)}>
                    <TableCell>
                      <Details>
                        <LayersIcon />
                        {targetVersion
                          ? (
                            <Link component={RouterLink} to={getLibraryVersionPath(row.libraryId, targetVersion)}>
                              {row.libraryId}
                            </Link>
                          )
                          : row.libraryId}
                        {row.previousVersion ?? '—'} → {row.version ?? '—'}
                      </Details>
                      <Details>
                        <DashboardIcon />
                        <Link
                          component={RouterLink}
                          to={getDashboardPath(row.dashboardId, row.dashboardVersion ?? row.previousDashboardVersion)}
                        >
                          {row.dashboardId}
                        </Link>
                      </Details>
                    </TableCell>
                    <TableCell>{row.paths?.map(path => path.join(' → ')).join(', ') || '—'}</TableCell>
                    <TableCell>
                      <Changes value={row.changeCounts} mode="compact" />
                    </TableCell>
                    <TableCell>
                      <Details>
                        {Object.entries(row.changeTypeCounts ?? {}).map(([type, count]) =>
                          count > 0 && <CustomChip key={type} value={`${type}: ${count}`} />,
                        )}
                      </Details>
                    </TableCell>
                  </TableRow>
                )
              })}
              {canLoadMore && (
                <TableRow>
                  <TableCell colSpan={4}>
                    <Box ref={sentinel}>
                      <LoadingIndicator />
                    </Box>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Box>
  )
}
DashboardReferenceChanges.displayName = 'DashboardReferenceChanges'
const Details = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(1),
  flexWrap: 'wrap',
}))
