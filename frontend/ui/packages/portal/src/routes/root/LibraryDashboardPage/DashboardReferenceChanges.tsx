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
import { Changes } from '@netcracker/qubership-apihub-ui-shared/components/Changes'
import { CustomChip } from '@netcracker/qubership-apihub-ui-shared/components/CustomChip'
import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { CONTENT_PLACEHOLDER_AREA, Placeholder } from '@netcracker/qubership-apihub-ui-shared/components/Placeholder'
import { DashboardIcon } from '@netcracker/qubership-apihub-ui-shared/icons/DashboardIcon'
import { LayersIcon } from '@netcracker/qubership-apihub-ui-shared/icons/LayersIcon'
import type { DashboardVersionDto } from '@portal/entities/libraryDashboards'
import type { FC } from 'react'
import { Link as RouterLink, useOutletContext } from 'react-router'
import { getCatalogError } from '../catalog/catalogErrors'
import { getLibraryVersionPath } from '../LibraryPage/LibraryVersionPage/libraryVersion'
import { useDashboardChanges } from './api/useDashboardChanges'
import { getDashboardPath } from './dashboardPaths'
import { getSourceKey, matchesDashboardChange } from './dashboardSources'

export const DashboardReferenceChanges: FC<{ search: string; filters: readonly string[] }> = ({ search, filters }) => {
  const { dashboardId, version } = useOutletContext<DashboardVersionDto>()
  const { data, error, isInitialLoading } = useDashboardChanges(dashboardId, version, 'references')
  if (isInitialLoading) {
    return <LoadingIndicator />
  }
  if (error) {
    return <Alert severity="error">{getCatalogError(error, 'comparison')}</Alert>
  }
  const rows = data?.filter(row => matchesDashboardChange(row, search, filters))
  if (!rows?.length) {
    return (
      <Placeholder
        area={CONTENT_PLACEHOLDER_AREA}
        invisible={false}
        message={data ? 'No changed references.' : 'No comparison for this revision.'}
      />
    )
  }
  return (
    <TableContainer sx={{ px: 3, py: 2 }}>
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
        </TableBody>
      </Table>
    </TableContainer>
  )
}
DashboardReferenceChanges.displayName = 'DashboardReferenceChanges'
const Details = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(1),
  flexWrap: 'wrap',
}))
