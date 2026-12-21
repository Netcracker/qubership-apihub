import { Alert } from '@mui/material'
import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { LayoutWithToolbar } from '@netcracker/qubership-apihub-ui-shared/components/PageLayouts/LayoutWithToolbar'
import { LIBRARY_DASHBOARD_PATH_PATTERN, LIBRARY_DASHBOARD_VERSION_PATTERN } from '@portal/routes'
import type { FC } from 'react'
import { Navigate, Outlet, useLocation, useMatch, useParams } from 'react-router'
import { CatalogActivityList } from '../catalog/CatalogActivityList'
import { getCatalogError } from '../catalog/catalogErrors'
import { useDashboard } from './api/useDashboard'
import { useDashboardVersion, useDashboardVersions } from './api/useDashboardVersions'
import { getDashboardActivityMessage } from './dashboardActivityMessages'
import { DashboardNavigation } from './DashboardNavigation'
import { getDashboardPath, parseDashboardVersion } from './dashboardPaths'
import { DashboardToolbar } from './DashboardToolbar'

export const LibraryDashboardPage: FC = () => {
  const { dashboardId: id = '', versionId = '' } = useParams()
  const location = useLocation()
  const activity = useMatch(`${LIBRARY_DASHBOARD_PATH_PATTERN}/activity`)
  const pin = activity ? new URLSearchParams(location.search).get('from') ?? '' : versionId
  const configuring = useMatch(`${LIBRARY_DASHBOARD_PATH_PATTERN}/configure`)
  const settings = useMatch(`${LIBRARY_DASHBOARD_PATH_PATTERN}/settings/*`)
  const atRoot = useMatch(LIBRARY_DASHBOARD_PATH_PATTERN)
  const atVersion = useMatch(`${LIBRARY_DASHBOARD_PATH_PATTERN}/${LIBRARY_DASHBOARD_VERSION_PATTERN}`)
  const parsed = parseDashboardVersion(pin)
  const { data: dashboard, error, isInitialLoading } = useDashboard(id)
  const versions = useDashboardVersions(atRoot ? id : '')
  const version = useDashboardVersion(id, parsed ? pin : '')
  if (isInitialLoading || versions.isInitialLoading || version.isInitialLoading) {
    return <LoadingIndicator />
  }
  if (!dashboard) {
    return <Alert severity="error">{error?.message ?? 'Library Dashboard not found'}</Alert>
  }
  const latest = versions.data?.[0]
  if (atRoot && latest) {
    return <Navigate replace to={getDashboardPath(id, latest.version)} />
  }
  if (
    !activity && version.data && (!parsed?.revision || atVersion)
  ) {
    const suffix = location.pathname.split('/versions/')[1]?.split('/').slice(1).join('/') || 'overview'
    return <Navigate replace to={getDashboardPath(id, version.data.version, suffix) + location.search} />
  }
  const failure = versions.error ?? version.error

  const content = <Outlet key={id} context={version.data} />
  if (configuring || settings) {
    return content
  }
  const body = pin && !parsed
    ? <Alert severity="error">Invalid dashboard version.</Alert>
    : failure
    ? <Alert severity="error">{getCatalogError(failure)}</Alert>
    : content
  return (
    <LayoutWithToolbar
      toolbar={
        <DashboardToolbar
          dashboard={dashboard}
          version={version.data}
        />
      }
      body={<DashboardNavigation id={id} version={version.data}>{body}</DashboardNavigation>}
    />
  )
}
LibraryDashboardPage.displayName = 'LibraryDashboardPage'

export const DashboardActivity: FC = () => {
  const { dashboardId = '' } = useParams()
  return <CatalogActivityList kind="dashboard" getMessage={getDashboardActivityMessage} catalogItemId={dashboardId} />
}
DashboardActivity.displayName = 'DashboardActivity'
