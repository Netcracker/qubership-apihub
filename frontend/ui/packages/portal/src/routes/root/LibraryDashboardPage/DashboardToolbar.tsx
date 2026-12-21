import { Box, Button, Divider, Link as MuiLink } from '@mui/material'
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
import type { FC, ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { LibraryBreadcrumbs } from '../LibraryPage/LibraryBreadcrumbs'
import { getManageableVersionStatuses } from '../LibraryPage/libraryPermissions'
import { getConfigurePath, getDashboardPath } from './dashboardPaths'
import { DashboardVersionSelector } from './DashboardVersionSelector'

type Props = { dashboard: DashboardDto; version?: DashboardVersionDto; title?: string; action?: ReactNode }

export const DashboardToolbar: FC<Props> = ({ dashboard, version, title, action }) => {
  const navigate = useNavigate()
  const id = dashboard.dashboardId
  const canPublish = !!getManageableVersionStatuses(dashboard).length
  const create = (
    <ButtonWithHint
      variant={version ? undefined : 'contained'}
      title={version ? '' : 'Create Version'}
      startIcon={version ? <AddIcon color="currentColor" /> : undefined}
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
          {version && (
            <>
              {title
                ? <VersionTitle version={version.version} revision={undefined} latestRevision subtitleVariant />
                : <DashboardVersionSelector id={id} pin={version.version} />}
              <VersionStatusChip
                label={PUBLISH_STATUSES.get(version.status)}
                status={version.status}
                sx={{ flexShrink: 0, whiteSpace: 'nowrap', height: 20 }}
                data-testid="VersionStatusChip"
              />
              {!title && (
                <>
                  <Divider orientation="vertical" sx={{ height: 20 }} />
                  {create}
                </>
              )}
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
                  to={getDashboardPath(id, version?.version)}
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
                      startIcon={<EditIcon />}
                      aria-label="Republish"
                      hint={canPublish ? 'Republish' : 'You do not have permission to create the version'}
                      disabled={!canPublish}
                      onClick={() => navigate(getConfigurePath(id, version.version))}
                      data-testid="EditButton"
                    />
                  )
                  : create}
                <LibrarySettingsButton dashboardId={id} visible />
              </>
            )}
        </Box>
      }
    />
  )
}
DashboardToolbar.displayName = 'DashboardToolbar'
