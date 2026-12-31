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
  Typography,
} from '@mui/material'
import { type FC, useRef, useState } from 'react'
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
import { useDocumentTitle } from '@netcracker/qubership-apihub-ui-shared/hooks/common/useDocumentTitle'
import { useIntersectionObserver } from '@netcracker/qubership-apihub-ui-shared/hooks/common/useIntersectionObserver'
import { DeleteIcon } from '@netcracker/qubership-apihub-ui-shared/icons/DeleteIcon'

import type { DashboardDto, DashboardVersionDto } from '@portal/entities/libraryDashboards'
import { useShowSuccessNotification } from '@portal/routes/root/BasePage/Notification'
import { LibraryErrorAlert } from '@portal/routes/root/LibraryPage/LibraryErrorAlert'

import { getCatalogError } from '../catalog/catalogErrors'
import { getManageableVersionStatuses, NO_VERSION_PERMISSION_HINT } from '../LibraryPage/libraryPermissions'
import { PackageVersionsSettingsControls } from '../PortalPage/PackageSettingsPage/VersionsPackageSettingsTab/PackageVersionsSettingsControls'
import {
  ALL_VERSION,
  type VersionStatusFilter,
} from '../PortalPage/PackageSettingsPage/VersionsPackageSettingsTab/versionStatusFilter'
import { useDashboardRevisionMutations } from './api/useDashboardRevisionMutations'
import { useDashboardVersionPages, useDashboardVersions } from './api/useDashboardVersions'
import { getDashboardPath, parseDashboardVersion } from './dashboardPaths'
import { EditDashboardRevisionDialog } from './EditDashboardRevisionDialog'

type RevisionDialog = 'edit' | 'delete'

export const DashboardRevisionSettings: FC = () => {
  const { dashboardId, name } = useOutletContext<DashboardDto>()
  useDocumentTitle(['Versions', name])
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<VersionStatusFilter>(ALL_VERSION)
  const { data, error, isLoading, isFetching, retry, hasNextPage, isFetchingNextPage, fetchNextPage } =
    useDashboardVersionPages(dashboardId, {
      textFilter: search.trim() || undefined,
      status: status === ALL_VERSION ? undefined : status,
    })
  const sentinel = useRef<HTMLDivElement>(null)
  const canLoadMore = !error && hasNextPage
  useIntersectionObserver(sentinel, isFetchingNextPage, canLoadMore, fetchNextPage)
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
      body={isLoading
        ? <LoadingIndicator />
        : !error && !data?.length
        ? (
          <Placeholder
            area={CONTENT_PLACEHOLDER_AREA}
            invisible={false}
            message={search.trim() || status !== ALL_VERSION ? 'No matching versions.' : 'No versions published yet.'}
          />
        )
        : (
          <Box display="flex" flexDirection="column" minHeight={0}>
            {error && (
              <LibraryErrorAlert message={getCatalogError(error)} onRetry={retry} retryDisabled={isFetching} />
            )}
            {!!data?.length && (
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
                    {canLoadMore && (
                      <TableRow>
                        <TableCell colSpan={6}>
                          <Box ref={sentinel}>
                            <LoadingIndicator />
                          </Box>
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Box>
        )}
    />
  )
}
DashboardRevisionSettings.displayName = 'DashboardRevisionSettings'

const RevisionRow: FC<{ item: DashboardVersionDto; latest?: boolean }> = ({ item, latest }) => {
  const dashboard = useOutletContext<DashboardDto>()
  const showSuccessNotification = useShowSuccessNotification()
  const [expanded, setExpanded] = useState(false)
  const [dialog, setDialog] = useState<RevisionDialog>()
  const name = parseDashboardVersion(item.version)?.name
  const history = useDashboardVersions(expanded && name ? item.dashboardId : '', { name: name })
  const { remove, clearError, isLoading, error } = useDashboardRevisionMutations(item.dashboardId, item.version)
  const failure = (dialog === 'delete' ? null : error) ?? history.error
  const canManage = getManageableVersionStatuses(dashboard).includes(item.status)
  const disabled = isLoading || !canManage
  // A false loading value tells ConfirmationDialog to call onCancel.
  const deleteLoading = isLoading || undefined
  const close = (): void => setDialog(undefined)
  const openDialog = (nextDialog: RevisionDialog): void => {
    clearError()
    setDialog(nextDialog)
  }
  return (
    <>
      <RevisionTableRow hover>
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
            <Tooltip title={canManage ? 'Edit' : NO_VERSION_PERMISSION_HINT}>
              <span>
                <IconButton
                  size="small"
                  aria-label={`Edit ${item.version}`}
                  disabled={disabled}
                  onClick={() => openDialog('edit')}
                >
                  <EditOutlinedIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title={canManage ? 'Delete' : NO_VERSION_PERMISSION_HINT}>
              <span>
                <IconButton
                  size="small"
                  aria-label={`Delete ${item.version}`}
                  disabled={disabled}
                  onClick={() => openDialog('delete')}
                >
                  <DeleteIcon color="currentColor" />
                </IconButton>
              </span>
            </Tooltip>
          </Actions>
        </TableCell>
      </RevisionTableRow>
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
          loading={deleteLoading}
          message={
            <>
              This dashboard revision will be deleted.
              {error && (
                <Typography component="span" display="block" color="error" role="alert">
                  {getCatalogError(error)}
                </Typography>
              )}
            </>
          }
          onConfirm={() => {
            if (!disabled) {
              remove(() => {
                close()
                showSuccessNotification({ message: 'Dashboard revision has been deleted' })
              })
            }
          }}
          onCancel={isLoading ? undefined : close}
        />
      )}
    </>
  )
}
RevisionRow.displayName = 'RevisionRow'
const RevisionTableRow = styled(TableRow)({ '&:focus-within .hoverable': { visibility: 'visible' } })
const Actions = styled(Box)({ display: 'flex', visibility: 'hidden' })
const Labels = styled(Box)(({ theme }) => ({ display: 'flex', flexWrap: 'wrap', gap: theme.spacing(0.5) }))
