import { Alert, Box, List, ListItemButton, ListItemText, Typography } from '@mui/material'
import type { FC } from 'react'
import { Outlet, useLocation, useNavigate, useOutletContext, useParams } from 'react-router'

import { PageLayout } from '@netcracker/qubership-apihub-ui-shared/components/PageLayout'
import { USER_ACCESS_MANAGEMENT_PERMISSION } from '@netcracker/qubership-apihub-ui-shared/entities/package-permissions'

import type { DashboardDto } from '@portal/entities/libraryDashboards'
import { LIBRARY_DASHBOARD_REVISIONS_PATTERN } from '@portal/routes'
import { CatalogAccessControl } from '../catalog/CatalogAccessControl'
import { useDashboard } from './api/useDashboard'
import { DashboardToolbar } from './DashboardToolbar'

export const DashboardSettings: FC = () => {
  const { dashboardId = '' } = useParams()
  const { data } = useDashboard(dashboardId)
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const settingsPath = pathname.replace(/\/+$/, '')
  if (!data) {
    return <Alert severity="error">Dashboard unavailable.</Alert>
  }
  const items = [
    { id: 'general', title: 'General', description: 'Dashboard information', url: 'general' },
    {
      id: LIBRARY_DASHBOARD_REVISIONS_PATTERN,
      title: 'Versions',
      description: 'Edit version information',
      url: LIBRARY_DASHBOARD_REVISIONS_PATTERN,
    },
  ]
  if (data.permissions?.includes(USER_ACCESS_MANAGEMENT_PERMISSION)) {
    items.push({
      id: 'members',
      title: 'User Access Control',
      description: 'Add users to dashboard',
      url: 'members',
    })
  }
  const current = items.find(item => settingsPath.endsWith(`/${item.id}`))

  return (
    <PageLayout
      toolbar={<DashboardToolbar dashboard={data} title={`${data.name}: Manage Library Dashboard`} />}
      navigation={
        <Box display="flex" height="100%" width="100%" flexDirection="column" overflow="hidden">
          <Box display="flex" gap={2} marginX={2} paddingY={2} alignItems="center" width="100%">
            <Typography variant="h3" noWrap>Dashboard Settings</Typography>
          </Box>
          <List>
            {items.map(({ id, title, description, url }) => (
              <ListItemButton
                key={id}
                selected={current?.id === id}
                onClick={() => navigate(url)}
                data-testid={`TabButton-${id}`}
              >
                <Box>
                  <ListItemText primary={title} />
                  <ListItemText primary={description} primaryTypographyProps={{ color: 'text.secondary' }} />
                </Box>
              </ListItemButton>
            ))}
          </List>
        </Box>
      }
      body={current || settingsPath.endsWith('/settings')
        ? <Outlet key={dashboardId} context={data} />
        : <Alert severity="warning">Access denied.</Alert>}
    />
  )
}
DashboardSettings.displayName = 'DashboardSettings'

export const DashboardMembers: FC = () => {
  const dashboard = useOutletContext<DashboardDto>()
  return (
    <CatalogAccessControl kind="dashboard" catalogItemId={dashboard.dashboardId} permissions={dashboard.permissions} />
  )
}
DashboardMembers.displayName = 'DashboardMembers'
