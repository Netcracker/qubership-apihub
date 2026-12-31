import { Alert } from '@mui/material'
import type { FC } from 'react'
import { Navigate, Outlet, useLocation, useMatch, useParams } from 'react-router'

import { ErrorPage } from '@netcracker/qubership-apihub-ui-shared/components/ErrorPage'
import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { LayoutWithToolbar } from '@netcracker/qubership-apihub-ui-shared/components/PageLayouts/LayoutWithToolbar'
import { useDocumentTitle } from '@netcracker/qubership-apihub-ui-shared/hooks/common/useDocumentTitle'
import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import { CatalogItemKinds } from '@portal/entities/libraries'
import { LIBRARY_DASHBOARD_PATH_PATTERN, LIBRARY_DASHBOARD_VERSION_PATTERN } from '@portal/routes'

import { CatalogActivityList } from '../catalog/CatalogActivityList'
import { getCatalogError } from '../catalog/catalogErrors'
import { useDashboard } from './api/useDashboard'
import { useDashboardVersion, useLatestDashboardVersion } from './api/useDashboardVersions'
import { getDashboardActivityMessage } from './dashboardActivityMessages'
import { DashboardNavigation } from './DashboardNavigation'
import { getDashboardPath, parseDashboardVersion } from './dashboardPaths'
import { DashboardToolbar } from './DashboardToolbar'

export const LibraryDashboardPage: FC = () => {
  const { dashboardId: id = '', versionId = '' } = useParams()
  const location = useLocation()
  const isActivity = !!useMatch(`${LIBRARY_DASHBOARD_PATH_PATTERN}/activity`)
  const pin = isActivity ? new URLSearchParams(location.search).get('from') ?? '' : versionId
  const configuring = useMatch(`${LIBRARY_DASHBOARD_PATH_PATTERN}/configure`)
  const settings = useMatch(`${LIBRARY_DASHBOARD_PATH_PATTERN}/settings/*`)
  const atRoot = useMatch(LIBRARY_DASHBOARD_PATH_PATTERN)
  const atVersion = useMatch(`${LIBRARY_DASHBOARD_PATH_PATTERN}/${LIBRARY_DASHBOARD_VERSION_PATTERN}`)
  const { data: dashboard, error, isInitialLoading } = useDashboard(id)
  const latest = useLatestDashboardVersion(atRoot ? id : '')
  const version = useDashboardVersion(id, parseDashboardVersion(pin) ? pin : '')
  if (isInitialLoading) {
    return <LoadingIndicator />
  }
  if (!dashboard) {
    const notFound = !error || (error instanceof HttpError && error.status === 404)
    return <ErrorPage title={notFound ? 'Library Dashboard not found' : getCatalogError(error)} homePath="/portal" />
  }
  const content = <Outlet key={id} context={version.data} />
  if (configuring || settings) {
    return content
  }
  const failure = latest.error ?? version.error
  const state = resolveDashboardBodyState({
    isActivity: isActivity,
    pin: pin,
    versionId: versionId,
    hasVersionData: !!version.data,
    isLoading: latest.isInitialLoading || version.isInitialLoading,
    versionError: failure,
  })
  if (atRoot && latest.data && state === 'content') {
    return <Navigate replace to={getDashboardPath(id, latest.data.version)} />
  }
  if (
    !isActivity && state === 'content' && version.data && (version.data.version !== pin || atVersion)
  ) {
    const suffix = location.pathname.split('/versions/')[1]?.split('/').slice(1).join('/') || 'overview'
    return <Navigate replace to={getDashboardPath(id, version.data.version, suffix) + location.search} />
  }
  let body = content
  switch (state) {
    case 'loading':
      body = <LoadingIndicator />
      break
    case 'invalid-version':
      body = <DashboardRevisionError dashboardName={dashboard.name} message="Invalid dashboard version." />
      break
    case 'error':
      body = (
        <DashboardRevisionError
          dashboardName={dashboard.name}
          message={failure ? getCatalogError(failure) : 'Dashboard revision unavailable.'}
        />
      )
      break
  }
  return (
    <LayoutWithToolbar
      toolbar={
        <DashboardToolbar
          dashboard={dashboard}
          version={version.data}
          pin={version.data?.version ?? (versionId || undefined)}
        />
      }
      body={<DashboardNavigation id={id} version={version.data}>{body}</DashboardNavigation>}
    />
  )
}
LibraryDashboardPage.displayName = 'LibraryDashboardPage'

export const DashboardActivity: FC = () => {
  const { dashboardId = '' } = useParams()
  const { data: dashboard } = useDashboard(dashboardId)
  useDocumentTitle(['Activity History', dashboard?.name ?? dashboardId])
  return (
    <CatalogActivityList
      kind={CatalogItemKinds.DASHBOARD}
      getMessage={getDashboardActivityMessage}
      catalogItemId={dashboardId}
    />
  )
}
DashboardActivity.displayName = 'DashboardActivity'

const DashboardRevisionError: FC<{ dashboardName: string; message: string }> = ({ dashboardName, message }) => {
  useDocumentTitle([dashboardName])
  return <Alert severity="error">{message}</Alert>
}
DashboardRevisionError.displayName = 'DashboardRevisionError'

type DashboardBodyOptions = {
  isActivity: boolean
  pin: string
  versionId: string
  hasVersionData: boolean
  isLoading: boolean
  versionError: Error | null
}

type DashboardBodyState = 'loading' | 'invalid-version' | 'error' | 'content'

export function resolveDashboardBodyState({
  isActivity,
  pin,
  versionId,
  hasVersionData,
  isLoading,
  versionError,
}: DashboardBodyOptions): DashboardBodyState {
  if (isActivity) {
    return 'content'
  }
  if (pin && !parseDashboardVersion(pin)) {
    return 'invalid-version'
  }
  if (isLoading) {
    return 'loading'
  }
  if (versionError || (versionId && !hasVersionData)) {
    return 'error'
  }
  return 'content'
}
