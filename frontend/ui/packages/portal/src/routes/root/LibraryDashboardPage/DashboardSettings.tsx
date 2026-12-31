import { Box, List, ListItemButton, ListItemText, styled, Typography } from '@mui/material'
import type { FC } from 'react'
import { Link, matchPath, Navigate, Outlet, useLocation, useOutletContext, useParams } from 'react-router'

import { ErrorPage } from '@netcracker/qubership-apihub-ui-shared/components/ErrorPage'
import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { PageLayout } from '@netcracker/qubership-apihub-ui-shared/components/PageLayout'
import {
  CONTENT_PLACEHOLDER_AREA,
  NO_PERMISSION,
  Placeholder,
} from '@netcracker/qubership-apihub-ui-shared/components/Placeholder'
import { USER_ACCESS_MANAGEMENT_PERMISSION } from '@netcracker/qubership-apihub-ui-shared/entities/package-permissions'
import { useDocumentTitle } from '@netcracker/qubership-apihub-ui-shared/hooks/common/useDocumentTitle'

import { CatalogItemKinds } from '@portal/entities/libraries'
import type { DashboardDto } from '@portal/entities/libraryDashboards'
import { LIBRARY_DASHBOARD_PATH_PATTERN, LIBRARY_DASHBOARD_SETTINGS_PATTERN } from '@portal/routes'

import { CatalogAccessControl } from '../catalog/CatalogAccessControl'
import { getCatalogError } from '../catalog/catalogErrors'
import { useDashboard } from './api/useDashboard'
import { type DashboardSettingsTab, getDashboardSettingsPath } from './dashboardPaths'
import { DashboardToolbar } from './DashboardToolbar'

const SETTINGS_ITEMS: readonly { id: DashboardSettingsTab; title: string; description: string }[] = [
  { id: 'general', title: 'General', description: 'Dashboard information' },
  { id: 'versions', title: 'Versions', description: 'Edit version information' },
  { id: 'members', title: 'User Access Control', description: 'Add users to dashboard' },
]

export const DashboardSettings: FC = () => {
  const { dashboardId = '' } = useParams()
  const { pathname } = useLocation()
  const { data, error, isInitialLoading } = useDashboard(dashboardId)
  const current = SETTINGS_ITEMS.find(({ id }) =>
    matchPath(`${LIBRARY_DASHBOARD_PATH_PATTERN}/${LIBRARY_DASHBOARD_SETTINGS_PATTERN}/${id}`, pathname),
  )
  if (isInitialLoading) {
    return <LoadingIndicator />
  }
  if (!data) {
    return <ErrorPage title={error ? getCatalogError(error) : 'Dashboard unavailable'} homePath="/portal" />
  }
  if (!current) {
    return <Navigate replace to={getDashboardSettingsPath(dashboardId, 'general')} />
  }
  const canManageMembers = !!data.permissions?.includes(USER_ACCESS_MANAGEMENT_PERMISSION)
  const items = canManageMembers ? SETTINGS_ITEMS : SETTINGS_ITEMS.filter(item => item.id !== 'members')

  return (
    <PageLayout
      toolbar={<DashboardToolbar dashboard={data} title={`${data.name}: Manage Library Dashboard`} />}
      navigation={
        <Box display="flex" height="100%" width="100%" flexDirection="column" overflow="hidden">
          <SettingsHeader>
            <Typography variant="h3" noWrap>Dashboard Settings</Typography>
          </SettingsHeader>
          <List>
            {items.map(({ id, title, description }) => (
              <ListItemButton
                key={id}
                selected={current.id === id}
                component={Link}
                to={getDashboardSettingsPath(dashboardId, id)}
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
      body={current.id === 'members' && !canManageMembers
        ? <Placeholder invisible={false} area={CONTENT_PLACEHOLDER_AREA} message={NO_PERMISSION} />
        : <Outlet key={dashboardId} context={data} />}
    />
  )
}
DashboardSettings.displayName = 'DashboardSettings'

export const DashboardMembers: FC = () => {
  const dashboard = useOutletContext<DashboardDto>()
  useDocumentTitle(['User Access Control', dashboard.name])
  return (
    <CatalogAccessControl
      kind={CatalogItemKinds.DASHBOARD}
      catalogItemId={dashboard.dashboardId}
      permissions={dashboard.permissions}
    />
  )
}
DashboardMembers.displayName = 'DashboardMembers'

const SettingsHeader = styled(Box)(({ theme }) => ({
  display: 'flex',
  gap: theme.spacing(2),
  alignItems: 'center',
  padding: theme.spacing(2),
}))
