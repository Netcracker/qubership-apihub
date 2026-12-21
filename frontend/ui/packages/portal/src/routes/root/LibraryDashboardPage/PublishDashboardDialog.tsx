import { LoadingButton } from '@mui/lab'
import { Alert, Button, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField } from '@mui/material'
import { DialogForm } from '@netcracker/qubership-apihub-ui-shared/components/DialogForm'
import { PUBLISH_STATUSES, type VersionStatus } from '@netcracker/qubership-apihub-ui-shared/entities/version-status'
import type { DashboardDto, DashboardReference, DashboardVersionDto } from '@portal/entities/libraryDashboards'
import { type FC, type FormEvent, useState } from 'react'
import { getCatalogError } from '../catalog/catalogErrors'
import { getManageableVersionStatuses } from '../LibraryPage/libraryPermissions'
import { usePublishDashboard } from './api/usePublishDashboard'
import { parseDashboardVersion } from './dashboardPaths'
import { getDashboardPublication } from './dashboardPublication'

type Props = {
  dashboard: DashboardDto
  source?: DashboardVersionDto
  references: readonly DashboardReference[]
  jdeps: string
  onClose: () => void
  onStart: (build: string) => void
}
export const PublishDashboardDialog: FC<Props> = ({ dashboard, source, references, jdeps, onClose, onStart }) => {
  const id = dashboard.dashboardId
  const statuses = getManageableVersionStatuses(dashboard)
  const { publish, error, isLoading } = usePublishDashboard(id, onStart)
  const [status, setStatus] = useState<VersionStatus>(
    source && statuses.includes(source.status) ? source.status : statuses[0],
  )
  const [version, setVersion] = useState(parseDashboardVersion(source?.version ?? '')?.name ?? '')
  const [previousVersion, setPreviousVersion] = useState(source?.version ?? '')
  const [labels, setLabels] = useState(source?.labels?.join(', ') ?? '')
  const [validation, setValidation] = useState('')

  function submit(): void {
    try {
      setValidation('')
      publish(getDashboardPublication(id, { version, status, previousVersion, labels, jdeps, references }))
    } catch (failure) {
      setValidation(failure instanceof Error ? failure.message : 'Invalid publication.')
    }
  }

  return (
    <DialogForm
      onSubmit={(event?: FormEvent) => {
        event?.preventDefault()
        submit()
      }}
      open
      width="440px"
      onClose={() => {
        if (!isLoading) {
          onClose()
        }
      }}
    >
      <DialogTitle>Publish Version</DialogTitle>
      <DialogContent>
        <Stack spacing={2} pt={1}>
          <TextField
            required
            label="Version"
            value={version}
            onChange={event => setVersion(event.target.value)}
          />
          <TextField
            select
            label="Status"
            value={status}
            onChange={event => {
              const selected = statuses.find(value => value === event.target.value)
              if (selected) {
                setStatus(selected)
              }
            }}
          >
            {statuses.map(value => <MenuItem key={value} value={value}>{PUBLISH_STATUSES.get(value)}</MenuItem>)}
          </TextField>
          <TextField
            label="Previous version or revision"
            value={previousVersion}
            onChange={event => setPreviousVersion(event.target.value)}
          />
          <TextField
            label="Labels (comma-separated)"
            value={labels}
            onChange={event => setLabels(event.target.value)}
          />

          {(validation || error) && <Alert severity="error">{validation || (error && getCatalogError(error))}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <LoadingButton
          loading={isLoading}
          data-testid="SubmitPublishButton"
          variant="contained"
          disabled={!version || !statuses.includes(status) || isLoading}
          type="submit"
        >
          Publish
        </LoadingButton>
        <Button
          variant="outlined"
          data-testid="CancelButton"
          disabled={isLoading}
          onClick={onClose}
        >
          Cancel
        </Button>
      </DialogActions>
    </DialogForm>
  )
}
PublishDashboardDialog.displayName = 'PublishDashboardDialog'
