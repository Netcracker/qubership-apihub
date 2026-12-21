import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import {
  Alert,
  Box,
  IconButton,
  Link,
  styled,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
} from '@mui/material'
import { type FC, useState } from 'react'
import { Link as RouterLink, useOutletContext } from 'react-router'

import { BodyCard } from '@netcracker/qubership-apihub-ui-shared/components/BodyCard'
import { ConfirmationDialog } from '@netcracker/qubership-apihub-ui-shared/components/ConfirmationDialog/ConfirmationDialog'
import { CustomChip } from '@netcracker/qubership-apihub-ui-shared/components/CustomChip'
import { ExpandableItem } from '@netcracker/qubership-apihub-ui-shared/components/ExpandableItem'
import { FormattedDate } from '@netcracker/qubership-apihub-ui-shared/components/FormattedDate'
import { FrontTruncatedText } from '@netcracker/qubership-apihub-ui-shared/components/FrontTruncatedText'
import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { CONTENT_PLACEHOLDER_AREA, Placeholder } from '@netcracker/qubership-apihub-ui-shared/components/Placeholder'
import { VersionStatusChip } from '@netcracker/qubership-apihub-ui-shared/components/VersionStatusChip'
import { PUBLISH_STATUSES } from '@netcracker/qubership-apihub-ui-shared/entities/version-status'
import { DeleteIcon } from '@netcracker/qubership-apihub-ui-shared/icons/DeleteIcon'

import type { DashboardDto, DashboardVersionDto } from '@portal/entities/libraryDashboards'
import { getCatalogError } from '../catalog/catalogErrors'
import { getManageableVersionStatuses } from '../LibraryPage/libraryPermissions'
import { PackageVersionsSettingsControls } from '../PortalPage/PackageSettingsPage/VersionsPackageSettingsTab/PackageVersionsSettingsControls'
import {
  ALL_VERSION,
  type VersionStatusFilter,
} from '../PortalPage/PackageSettingsPage/VersionsPackageSettingsTab/versionStatusFilter'
import { useDashboardRevisionMutations } from './api/useDashboardRevisionMutations'
import { useDashboardVersions } from './api/useDashboardVersions'
import { getDashboardPath, parseDashboardVersion } from './dashboardPaths'
import { EditDashboardRevisionDialog } from './EditDashboardRevisionDialog'

export const DashboardRevisionSettings: FC = () => {
  const { dashboardId } = useOutletContext<DashboardDto>()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<VersionStatusFilter>(ALL_VERSION)
  const { data, error, isInitialLoading } = useDashboardVersions(dashboardId, {
    textFilter: search.trim() || undefined,
    status: status === ALL_VERSION ? undefined : status,
  })
  return (
    <BodyCard
      header="Versions"
      action={
        <PackageVersionsSettingsControls
          status={status}
          onStatusFilterChange={value => {
            if (value) {
              setStatus(value)
            }
          }}
          onSearchValueChange={setSearch}
        />
      }
      body={isInitialLoading
        ? <LoadingIndicator />
        : error
        ? <Alert severity="error">{getCatalogError(error)}</Alert>
        : !data?.length
        ? (
          <Placeholder
            area={CONTENT_PLACEHOLDER_AREA}
            invisible={false}
            message={search || status !== ALL_VERSION ? 'No matching versions.' : 'No versions published yet.'}
          />
        )
        : (
          <TableContainer>
            <Table stickyHeader>
              <TableHead>
                <TableRow>
                  <TableCell>Version / Revision</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Labels</TableCell>
                  <TableCell>Publication Date</TableCell>
                  <TableCell>Published By</TableCell>
                  <TableCell>Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {data.map(item => <RevisionRow key={item.version} item={item} latest />)}
              </TableBody>
            </Table>
          </TableContainer>
        )}
    />
  )
}
DashboardRevisionSettings.displayName = 'DashboardRevisionSettings'

const RevisionRow: FC<{ item: DashboardVersionDto; latest?: boolean }> = ({ item, latest }) => {
  const dashboard = useOutletContext<DashboardDto>()
  const [expanded, setExpanded] = useState(false)
  const [dialog, setDialog] = useState<'edit' | 'delete'>()
  const name = parseDashboardVersion(item.version)?.name
  const history = useDashboardVersions(expanded && name ? item.dashboardId : '', { name: name })
  const { remove, isLoading, error } = useDashboardRevisionMutations(item.dashboardId, item.version)
  const failure = error ?? history.error
  const disabled = isLoading || !getManageableVersionStatuses(dashboard).includes(item.status)
  const close = (): void => setDialog(undefined)
  return (
    <>
      <TableRow hover>
        <TableCell>
          <ExpandableItem
            expanded={expanded}
            onToggle={setExpanded}
            showToggler={!!latest && !!name && item.revision > 1}
          >
            <FrontTruncatedText text={item.version}>
              <Link component={RouterLink} to={getDashboardPath(item.dashboardId, item.version)}>{item.version}</Link>
            </FrontTruncatedText>
          </ExpandableItem>
        </TableCell>
        <TableCell>
          <VersionStatusChip status={item.status} label={PUBLISH_STATUSES.get(item.status)} />
        </TableCell>
        <TableCell>
          <Labels>{item.labels?.map(label => <CustomChip key={label} value={label} />)}</Labels>
        </TableCell>
        <TableCell>
          <FormattedDate value={item.createdAt} />
        </TableCell>
        <TableCell>{item.createdBy}</TableCell>
        <TableCell>
          <Actions className="hoverable">
            <Tooltip title="Edit">
              <span>
                <IconButton
                  size="small"
                  aria-label={`Edit ${item.version}`}
                  disabled={disabled}
                  onClick={() => setDialog('edit')}
                >
                  <EditOutlinedIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title="Delete">
              <span>
                <IconButton
                  size="small"
                  aria-label={`Delete ${item.version}`}
                  disabled={disabled}
                  onClick={() => setDialog('delete')}
                >
                  <DeleteIcon />
                </IconButton>
              </span>
            </Tooltip>
          </Actions>
        </TableCell>
      </TableRow>
      {(failure || history.isInitialLoading) && (
        <TableRow>
          <TableCell colSpan={6}>
            {failure
              ? <Alert severity="error">{getCatalogError(failure)}</Alert>
              : <LoadingIndicator />}
          </TableCell>
        </TableRow>
      )}
      {expanded &&
        history.data?.filter(other => other.version !== item.version).map(other => (
          <RevisionRow key={other.version} item={other} />
        ))}
      {dialog === 'edit' && <EditDashboardRevisionDialog item={item} onClose={close} />}
      {dialog === 'delete' && (
        <ConfirmationDialog
          open
          title={`Delete revision ${item.version}?`}
          onConfirm={() => {
            close()
            remove()
          }}
          onCancel={close}
        />
      )}
    </>
  )
}
RevisionRow.displayName = 'RevisionRow'
const Actions = styled(Box)({ display: 'flex', visibility: 'hidden' })
const Labels = styled(Box)(({ theme }) => ({ display: 'flex', flexWrap: 'wrap', gap: theme.spacing(0.5) }))
