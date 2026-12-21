import { LoadingButton } from '@mui/lab'
import { Alert, Box, Button, DialogActions, DialogContent, DialogTitle, MenuItem, styled, TextField } from '@mui/material'
import { type FC, type FormEvent, useState } from 'react'
import { useOutletContext } from 'react-router'

import { DialogForm } from '@netcracker/qubership-apihub-ui-shared/components/DialogForm'
import { LabelsAutocomplete } from '@netcracker/qubership-apihub-ui-shared/components/LabelsAutocomplete'
import { VersionStatusChip } from '@netcracker/qubership-apihub-ui-shared/components/VersionStatusChip'
import { PUBLISH_STATUSES } from '@netcracker/qubership-apihub-ui-shared/entities/version-status'

import type { DashboardDto, DashboardVersionDto } from '@portal/entities/libraryDashboards'
import { getCatalogError } from '../catalog/catalogErrors'
import { getManageableVersionStatuses } from '../LibraryPage/libraryPermissions'
import { getRevisionPatch, useDashboardRevisionMutations } from './api/useDashboardRevisionMutations'

export const EditDashboardRevisionDialog: FC<{ item: DashboardVersionDto; onClose: () => void }> = (
  { item, onClose },
) => {
  const dashboard = useOutletContext<DashboardDto>()
  const statuses = getManageableVersionStatuses(dashboard)
  const [labels, setLabels] = useState(item.labels ?? [])
  const [status, setStatus] = useState(item.status)
  const { save, isLoading, error } = useDashboardRevisionMutations(item.dashboardId, item.version)
  const patch = getRevisionPatch(item, status, labels)
  const disabled = isLoading || !statuses.includes(item.status) || !statuses.includes(status) ||
    !Object.keys(patch).length
  const submit = (event?: FormEvent): void => {
    event?.preventDefault()
    if (!disabled) {
      save(patch, onClose)
    }
  }
  return (
    <DialogForm open width="440px" onSubmit={submit} onClose={isLoading ? undefined : onClose}>
      <DialogTitle>Edit Revision</DialogTitle>
      <EditContent>
        <TextField disabled label="Version / Revision" value={item.version} />
        <TextField
          select
          label="Status"
          disabled={isLoading}
          value={status}
          onChange={event => {
            const selected = statuses.find(value => value === event.target.value)
            if (selected) {
              setStatus(selected)
            }
          }}
        >
          {statuses.map(value => (
            <MenuItem key={value} value={value}>
              <VersionStatusChip status={value} label={PUBLISH_STATUSES.get(value)} />
            </MenuItem>
          ))}
        </TextField>
        <Box
          onKeyDown={event => {
            if (event.key === 'Enter') {
              event.preventDefault()
            }
          }}
        >
          <LabelsAutocomplete value={labels} onChange={(_, values) => setLabels(values)} disabled={isLoading} />
        </Box>
        {error && <Alert severity="error">{getCatalogError(error)}</Alert>}
      </EditContent>
      <DialogActions>
        <LoadingButton type="submit" variant="contained" loading={isLoading} disabled={disabled}>Save</LoadingButton>
        <Button variant="outlined" onClick={onClose} disabled={isLoading}>Cancel</Button>
      </DialogActions>
    </DialogForm>
  )
}
EditDashboardRevisionDialog.displayName = 'EditDashboardRevisionDialog'
const EditContent = styled(DialogContent)(({ theme }) => ({ display: 'grid', gap: theme.spacing(2) }))
