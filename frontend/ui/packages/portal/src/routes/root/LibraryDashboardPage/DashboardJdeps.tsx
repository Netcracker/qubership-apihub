import { Alert, Box, Button, Stack } from '@mui/material'
import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import type { DashboardVersionDto } from '@portal/entities/libraryDashboards'
import type { FC } from 'react'
import { useOutletContext } from 'react-router'
import { getCatalogError } from '../catalog/catalogErrors'
import { useDashboardContent } from './api/useDashboardContent'
import { isMissingDashboardContent } from './dashboardErrors'

export const DashboardJdeps: FC = () => {
  const { dashboardId, version } = useOutletContext<DashboardVersionDto>()
  const { data, error } = useDashboardContent(dashboardId, version, 'jdeps')
  if (error) {
    return (
      <Alert severity={isMissingDashboardContent(error) ? 'info' : 'error'}>
        {getCatalogError(error, 'jdeps')}
      </Alert>
    )
  }
  if (!data) {
    return <LoadingIndicator />
  }
  return (
    <Stack alignItems="flex-start">
      <Button
        variant="outlined"
        onClick={() => {
          const link = document.createElement('a')
          link.href = URL.createObjectURL(new Blob([data.jdeps], { type: 'text/plain' }))
          link.download = `${dashboardId}-${version}-jdeps.txt`
          link.click()
          setTimeout(() => URL.revokeObjectURL(link.href), 0)
        }}
      >
        Download jdeps
      </Button>
      <Box component="pre" maxWidth="100%" overflow="auto">{data.jdeps}</Box>
    </Stack>
  )
}
DashboardJdeps.displayName = 'DashboardJdeps'
