import { Alert, Box, Button, Stack } from '@mui/material'
import type { FC } from 'react'
import { useOutletContext } from 'react-router'

import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { useDocumentTitle } from '@netcracker/qubership-apihub-ui-shared/hooks/common/useDocumentTitle'

import type { DashboardVersionDto } from '@portal/entities/libraryDashboards'

import { getCatalogError } from '../catalog/catalogErrors'
import { useDashboard } from './api/useDashboard'
import { useDashboardContent } from './api/useDashboardContent'
import { isMissingDashboardContent } from './dashboardErrors'

export const DashboardJdeps: FC = () => {
  const { dashboardId, version } = useOutletContext<DashboardVersionDto>()
  const { data: dashboard } = useDashboard(dashboardId)
  useDocumentTitle(['jdeps', version, dashboard?.name ?? dashboardId])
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
          const url = URL.createObjectURL(new Blob([data.jdeps], { type: 'text/plain' }))
          link.href = url
          link.download = `${dashboardId}-${version}-jdeps.txt`
          document.body.append(link)
          try {
            link.click()
          } finally {
            link.remove()
            setTimeout(() => URL.revokeObjectURL(url), 1000)
          }
        }}
      >
        Download jdeps
      </Button>
      <Box component="pre" maxWidth="100%" overflow="auto">{data.jdeps}</Box>
    </Stack>
  )
}
DashboardJdeps.displayName = 'DashboardJdeps'
