import { Box, Button, Divider, Link as MuiLink, styled } from '@mui/material'
import type { FC, ReactNode } from 'react'
import { Link, useMatch, useNavigate } from 'react-router'

import { ButtonWithHint } from '@netcracker/qubership-apihub-ui-shared/components/Buttons/ButtonWithHint'
import { OutlinedIconButton } from '@netcracker/qubership-apihub-ui-shared/components/OutlinedIconButton'
import { VersionTitle } from '@netcracker/qubership-apihub-ui-shared/components/Titles/VersionTitle'
import { Toolbar } from '@netcracker/qubership-apihub-ui-shared/components/Toolbar'
import { ToolbarTitle } from '@netcracker/qubership-apihub-ui-shared/components/ToolbarTitle'
import { VersionStatusChip } from '@netcracker/qubership-apihub-ui-shared/components/VersionStatusChip'
import { PUBLISH_STATUSES } from '@netcracker/qubership-apihub-ui-shared/entities/version-status'
import { AddIcon } from '@netcracker/qubership-apihub-ui-shared/icons/AddIcon'
import { EditIcon } from '@netcracker/qubership-apihub-ui-shared/icons/EditIcon'
import { ExitIcon } from '@netcracker/qubership-apihub-ui-shared/icons/ExitIcon'

import { LibrarySettingsButton } from '@portal/components/LibrarySettingsButton'
import type { DashboardDto, DashboardVersionDto } from '@portal/entities/libraryDashboards'
import { LIBRARY_DASHBOARD_PATH_PATTERN, LIBRARY_DASHBOARD_SETTINGS_PATTERN } from '@portal/routes'
import { useBackwardLocationContext } from '@portal/routes/BackwardLocationProvider'

import { LibraryBreadcrumbs } from '../LibraryPage/LibraryBreadcrumbs'
import { getManageableVersionStatuses } from '../LibraryPage/libraryPermissions'
import { getConfigurePath, getDashboardPath } from './dashboardPaths'
import { DashboardVersionSelector } from './DashboardVersionSelector'

type Props = {
  dashboard: DashboardDto
  version?: DashboardVersionDto
  pin?: string
  title?: string
  action?: ReactNode
}

export const DashboardToolbar: FC<Props> = ({ dashboard, version, pin, title, action }) => {
  const navigate = useNavigate()
  const { fromLibrarySettings } = useBackwardLocationContext()
  const isSettings = !!useMatch(`${LIBRARY_DASHBOARD_PATH_PATTERN}/${LIBRARY_DASHBOARD_SETTINGS_PATTERN}/*`)
  const id = dashboard.dashboardId
  const selectedPin = version?.version ?? pin
  const exitPath = isSettings && fromLibrarySettings ? fromLibrarySettings : getDashboardPath(id, version?.version)
  const canPublish = !!getManageableVersionStatuses(dashboard).length
  const create = (
    <ButtonWithHint
      variant={selectedPin ? undefined : 'contained'}
      title={selectedPin ? '' : 'Create Version'}
      startIcon={selectedPin ? <AddIcon color="currentColor" /> : undefined}
      color="primary"
      aria-label="Create Version"
      disabled={!canPublish}
      hint={canPublish ? 'Create Version' : 'You do not have permission to create the version'}
      onClick={() => navigate(getConfigurePath(id))}
      data-testid="CreateVersionButton"
    />
  )
  return (
    <Toolbar
      fullWidthHeader
      data-testid="LibraryDashboardToolbar"
      breadcrumbs={
        <LibraryBreadcrumbs library={dashboard}>
          {title && <MuiLink component={Link} to={getDashboardPath(id)}>{dashboard.name}</MuiLink>}
        </LibraryBreadcrumbs>
      }
      header={
        <>
          <ToolbarTitle
            value={title ?? dashboard.name}
            titleTypographyProps={{ sx: { minWidth: 0, flex: '0 1 auto' } }}
          />
          {title && version && (
            <VersionTitle version={version.version} revision={undefined} latestRevision subtitleVariant />
          )}
          {!title && selectedPin && <DashboardVersionSelector id={id} pin={selectedPin} />}
          {version && (
            <DashboardStatusChip
              label={PUBLISH_STATUSES.get(version.status)}
              status={version.status}
              data-testid="VersionStatusChip"
            />
          )}
          {!title && selectedPin && (
            <>
              <VersionDivider orientation="vertical" />
              {create}
            </>
          )}
        </>
      }
      action={
        <Box display="flex" gap={2}>
          {title
            ? (
              <>
                {action}
                <Button
                  component={Link}
                  to={exitPath}
                  variant="outlined"
                  startIcon={<ExitIcon />}
                  data-testid="ExitButton"
                >
                  Exit
                </Button>
              </>
            )
            : (
              <>
                {version
                  ? (
                    <OutlinedIconButton
                      startIcon={<EditIcon color="currentColor" />}
                      aria-label="Republish"
                      hint={canPublish ? 'Republish' : 'You do not have permission to create the version'}
                      disabled={!canPublish}
                      onClick={() => navigate(getConfigurePath(id, version.version))}
                      data-testid="EditButton"
                    />
                  )
                  : !selectedPin && create}
                <LibrarySettingsButton dashboardId={id} visible />
              </>
            )}
        </Box>
      }
    />
  )
}
DashboardToolbar.displayName = 'DashboardToolbar'

const DashboardStatusChip = styled(VersionStatusChip)(({ theme }) => ({
  flexShrink: 0,
  whiteSpace: 'nowrap',
  height: theme.spacing(2.5),
}))

const VersionDivider = styled(Divider)(({ theme }) => ({
  height: theme.spacing(2.5),
}))
