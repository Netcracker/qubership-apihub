import { LoadingButton } from '@mui/lab'
import {
  Alert,
  Button,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  MenuItem,
  Stack,
  TextField,
} from '@mui/material'
import { BodyCard } from '@netcracker/qubership-apihub-ui-shared/components/BodyCard'
import { ButtonWithHint } from '@netcracker/qubership-apihub-ui-shared/components/Buttons/ButtonWithHint'
import { DialogForm } from '@netcracker/qubership-apihub-ui-shared/components/DialogForm'
import {
  CREATE_AND_UPDATE_PACKAGE_PERMISSION,
  DELETE_PACKAGE_PERMISSION,
} from '@netcracker/qubership-apihub-ui-shared/entities/package-permissions'
import { PRIVATE_PACKAGE_ROLE } from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import { DeleteIcon } from '@netcracker/qubership-apihub-ui-shared/icons/DeleteIcon'
import { TitledValue } from '@portal/components/TitledValue'
import type { DashboardDto } from '@portal/entities/libraryDashboards'
import { getGroupPath, getWorkspacePath } from '@portal/routes/NavigationProvider'
import { type FC, useState } from 'react'
import { Navigate, useOutletContext } from 'react-router'
import { getCatalogError } from '../catalog/catalogErrors'
import { getCatalogRoleLabel } from '../catalog/catalogRoleLabel'
import { useCatalogRoles } from '../catalog/useCatalogRoles'
import { hasLibraryPermission } from '../LibraryPage/libraryPermissions'
import { usePackage } from '../usePackage'
import { useDashboardMutations } from './api/useDashboardMutations'

export const DashboardGeneralSettings: FC = () => {
  const dashboard = useOutletContext<DashboardDto>()
  const { save, remove, deleted, error, isLoading } = useDashboardMutations(dashboard.dashboardId)
  const [editing, setEditing] = useState(false)
  const [parent] = usePackage({ packageKey: dashboard.parentPackageId })
  const [name, setName] = useState(dashboard.name)
  const [description, setDescription] = useState(dashboard.description ?? '')
  const [role, setRole] = useState(dashboard.defaultRole)
  const [confirmation, setConfirmation] = useState<string>()
  const canEdit = hasLibraryPermission(dashboard, CREATE_AND_UPDATE_PACKAGE_PERMISSION)
  const disabled = deleted || isLoading || !canEdit
  const [roles, rolesLoading, rolesError] = useCatalogRoles(dashboard.dashboardId, editing && !disabled)
  const patch = {
    ...(name.trim() !== dashboard.name && { name: name.trim() }),
    ...(description !== (dashboard.description ?? '') && { description: description }),
    ...(role !== dashboard.defaultRole && { defaultRole: role }),
  }

  const canDelete = hasLibraryPermission(dashboard, DELETE_PACKAGE_PERMISSION)
  const parentId = dashboard.parentPackageId
  if (deleted) {
    return (
      <Navigate
        replace
        to={parentId.includes('.')
          ? getGroupPath({ groupKey: parentId })
          : getWorkspacePath({ workspaceKey: parentId })}
      />
    )
  }
  const actions = editing
    ? (
      <Stack direction="row" spacing={2}>
        <Button variant="outlined" disabled={isLoading} onClick={() => setEditing(false)} data-testid="CancelButton">
          Cancel
        </Button>
        <LoadingButton
          variant="contained"
          loading={isLoading}
          disabled={disabled || !name.trim() || !Object.keys(patch).length}
          onClick={() => save(patch, () => setEditing(false))}
          data-testid="SaveButton"
        >
          Save
        </LoadingButton>
      </Stack>
    )
    : (
      <Stack direction="row" spacing={2}>
        <ButtonWithHint
          variant="outlined"
          title="Edit"
          disabled={disabled}
          disableHint={canEdit}
          hint="You do not have permission to edit the dashboard"
          onClick={() => {
            setName(dashboard.name)
            setDescription(dashboard.description ?? '')
            setRole(dashboard.defaultRole)
            setEditing(true)
          }}
          data-testid="EditButton"
        />
        <ButtonWithHint
          variant="outlined"
          color="error"
          startIcon={<DeleteIcon />}
          title="Delete"
          disabled={!canDelete || isLoading}
          disableHint={canDelete}
          hint="You do not have permission to delete the dashboard"
          onClick={() => setConfirmation('')}
          data-testid="DeleteButton"
        />
      </Stack>
    )
  return (
    <BodyCard
      header="General"
      action={actions}
      body={
        <Stack spacing={2}>
          {error && <Alert severity="error">{getCatalogError(error)}</Alert>}
          {editing
            ? (
              <Grid container spacing={3}>
                <Grid item xs={12} md={6}>
                  <TextField
                    fullWidth
                    required
                    label="Library Dashboard Name"
                    value={name}
                    disabled={disabled}
                    onChange={event => setName(event.target.value)}
                  />
                </Grid>
                <Grid item xs={12} md={6}>
                  <TitledValue title="Alias" value={dashboard.alias} />
                </Grid>
                <Grid item xs={12} md={6}>
                  <TextField
                    fullWidth
                    select
                    label="Default Role"
                    value={role}
                    disabled={disabled || rolesLoading || !!rolesError}
                    error={!!rolesError}
                    helperText={rolesError?.message}
                    onChange={event => setRole(event.target.value)}
                  >
                    {Array.from(
                      new Set([
                        PRIVATE_PACKAGE_ROLE,
                        dashboard.defaultRole,
                        ...roles.map(item => item.key),
                      ]),
                    ).map(value => (
                      <MenuItem key={value} value={value}>
                        {value === PRIVATE_PACKAGE_ROLE
                          ? getCatalogRoleLabel(value)
                          : roles.find(item => item.key === value)?.role ?? getCatalogRoleLabel(value)}
                      </MenuItem>
                    ))}
                  </TextField>
                </Grid>
                <Grid item xs={12} md={6}>
                  <TitledValue title="Parent Group" value={parent?.name ?? dashboard.parentPackageId} />
                </Grid>
                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    multiline
                    minRows={4}
                    label="Description"
                    value={description}
                    disabled={disabled}
                    onChange={event => setDescription(event.target.value)}
                  />
                </Grid>
              </Grid>
            )
            : (
              <Grid container spacing={3}>
                <Grid item xs={12} md={6}>
                  <TitledValue title="Library Dashboard Name" value={dashboard.name} />
                </Grid>
                <Grid item xs={12} md={6}>
                  <TitledValue title="Alias" value={dashboard.alias} />
                </Grid>
                <Grid item xs={12} md={6}>
                  <TitledValue title="Parent Group" value={parent?.name ?? dashboard.parentPackageId} />
                </Grid>
                <Grid item xs={12} md={6}>
                  <TitledValue title="Default Role" value={getCatalogRoleLabel(dashboard.defaultRole)} />
                </Grid>
                <Grid item xs={12} md={12}>
                  <TitledValue title="Description" value={dashboard.description || '—'} />
                </Grid>
              </Grid>
            )}
          <DialogForm width="440px" open={confirmation !== undefined} onClose={() => setConfirmation(undefined)}>
            <DialogTitle>Delete Library Dashboard</DialogTitle>
            <DialogContent>
              <TextField
                autoFocus
                fullWidth
                margin="normal"
                label="Enter the dashboard name to confirm"
                helperText={dashboard.name}
                value={confirmation ?? ''}
                onChange={event => setConfirmation(event.target.value)}
              />
            </DialogContent>
            <DialogActions>
              <Button
                variant="contained"
                color="error"
                disabled={confirmation !== dashboard.name}
                onClick={() => {
                  setConfirmation(undefined)
                  remove()
                }}
                data-testid="ConfirmDeleteButton"
              >
                Delete
              </Button>
              <Button variant="outlined" onClick={() => setConfirmation(undefined)} data-testid="CancelButton">
                Cancel
              </Button>
            </DialogActions>
          </DialogForm>
        </Stack>
      }
    />
  )
}
DashboardGeneralSettings.displayName = 'DashboardGeneralSettings'
