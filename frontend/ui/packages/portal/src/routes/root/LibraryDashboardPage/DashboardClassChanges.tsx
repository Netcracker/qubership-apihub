import { Alert, Stack, Table, TableBody, Typography } from '@mui/material'
import type { FC } from 'react'
import { useOutletContext } from 'react-router'

import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { CONTENT_PLACEHOLDER_AREA, Placeholder } from '@netcracker/qubership-apihub-ui-shared/components/Placeholder'

import type { DashboardVersionDto } from '@portal/entities/libraryDashboards'

import { getCatalogError } from '../catalog/catalogErrors'
import { JavaChangeDetails } from '../LibraryPage/LibraryVersionPage/javaapi/JavaChangeDetails'
import { useDashboardChanges } from './api/useDashboardChanges'
import { formatSource, groupSourceChanges } from './dashboardSources'

export const DashboardClassChanges: FC<{ classId: string; source?: string }> = ({ classId, source }) => {
  const { dashboardId, version } = useOutletContext<DashboardVersionDto>()
  const { data, error, isInitialLoading } = useDashboardChanges(dashboardId, version, classId)
  if (isInitialLoading) {
    return <LoadingIndicator />
  }
  if (error) {
    return <Alert severity="error">{getCatalogError(error, 'comparison')}</Alert>
  }
  if (!data) {
    return <Placeholder area={CONTENT_PLACEHOLDER_AREA} invisible={false} message="No comparison for this revision." />
  }
  const groups = Object.entries(groupSourceChanges(data)).filter(([key]) => !source || key === source)
  if (!groups.length) {
    return <Placeholder area={CONTENT_PLACEHOLDER_AREA} invisible={false} message="No changes for this source." />
  }
  return (
    <Stack spacing={2} px={3} py={2}>
      {groups.map(([key, rows]) => (
        <Stack key={key}>
          {!source && <Typography>{classId} · {formatSource(rows[0])}</Typography>}
          <Table>
            <TableBody>
              <JavaChangeDetails className={classId} rows={rows} isLoading={false} columnCount={1} />
            </TableBody>
          </Table>
        </Stack>
      ))}
    </Stack>
  )
}
DashboardClassChanges.displayName = 'DashboardClassChanges'
