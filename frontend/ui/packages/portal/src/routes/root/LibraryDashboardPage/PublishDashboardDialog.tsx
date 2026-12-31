import { LoadingButton } from '@mui/lab'
import {
  Alert,
  Box,
  Button,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
} from '@mui/material'
import { type FC, type FormEvent, useState } from 'react'

import { DialogForm } from '@netcracker/qubership-apihub-ui-shared/components/DialogForm'
import { LabelsAutocomplete } from '@netcracker/qubership-apihub-ui-shared/components/LabelsAutocomplete'
import { PUBLISH_STATUSES, type VersionStatus } from '@netcracker/qubership-apihub-ui-shared/entities/version-status'

import type { DashboardDto, DashboardReference, DashboardVersionDto } from '@portal/entities/libraryDashboards'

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
  const { publish, clearError, error, isLoading } = usePublishDashboard(id, onStart)
  const [status, setStatus] = useState<VersionStatus>(
    source && statuses.includes(source.status) ? source.status : statuses[0],
  )
  const [version, setVersion] = useState(parseDashboardVersion(source?.version ?? '')?.name ?? '')
  const [previousVersion, setPreviousVersion] = useState(source?.previousVersion ?? '')
  const [labels, setLabels] = useState(() => [...source?.labels ?? []])
  const [validation, setValidation] = useState('')
  const canSubmit = !isLoading && !!version.trim() && statuses.includes(status)

  const clearErrors = (): void => {
    setValidation('')
    clearError()
  }
  const submit = (event?: FormEvent): void => {
    event?.preventDefault()
    if (!canSubmit) {
      return
    }
    try {
      setValidation('')
      publish(getDashboardPublication(id, { version, status, previousVersion, labels, jdeps, references }))
    } catch (failure) {
      setValidation(failure instanceof Error ? failure.message : 'Invalid publication.')
    }
  }

  return (
    <DialogForm
      onSubmit={submit}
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
            disabled={isLoading}
            onChange={event => {
              setVersion(event.target.value)
              clearErrors()
            }}
          />
          <TextField
            select
            label="Status"
            value={statuses.includes(status) ? status : ''}
            disabled={isLoading}
            onChange={event => {
              const selected = statuses.find(value => value === event.target.value)
              if (selected) {
                setStatus(selected)
                clearErrors()
              }
            }}
          >
            {statuses.map(value => <MenuItem key={value} value={value}>{PUBLISH_STATUSES.get(value)}</MenuItem>)}
          </TextField>
          <TextField
            label="Previous version or revision"
            value={previousVersion}
            disabled={isLoading}
            onChange={event => {
              setPreviousVersion(event.target.value)
              clearErrors()
            }}
          />
          <Box
            onKeyDown={event => {
              if (event.key === 'Enter') {
                event.preventDefault()
              }
            }}
          >
            <LabelsAutocomplete
              value={labels}
              disabled={isLoading}
              onChange={(_, values) => {
                setLabels(values)
                clearErrors()
              }}
            />
          </Box>

          {(validation || error) && <Alert severity="error">{validation || (error && getCatalogError(error))}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <LoadingButton
          loading={isLoading}
          data-testid="SubmitPublishButton"
          variant="contained"
          disabled={!canSubmit}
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
