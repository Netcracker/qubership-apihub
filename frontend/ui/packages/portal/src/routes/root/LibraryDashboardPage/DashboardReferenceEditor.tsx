import { LoadingButton } from '@mui/lab'
import { Alert, Autocomplete, Button, DialogActions, DialogContent, DialogTitle, Stack, TextField } from '@mui/material'
import { type FC, type FormEvent, useState } from 'react'

import { DialogForm } from '@netcracker/qubership-apihub-ui-shared/components/DialogForm'
import { WORKSPACE_KIND } from '@netcracker/qubership-apihub-ui-shared/entities/packages'

import type { DashboardReference } from '@portal/entities/libraryDashboards'
import { getCatalogError } from '../catalog/catalogErrors'
import { useLibraryVersions } from '../LibraryPage/useLibraryVersions'
import { useLibraries } from '../useLibraries'
import { usePackages } from '../usePackages'
import { useDashboardVersions } from './api/useDashboardVersions'
import { parseDashboardVersion } from './dashboardPaths'

type Props = {
  parent: string
  id: string
  references: readonly DashboardReference[]
  onClose: () => void
  onChange: (refs: DashboardReference[]) => void
}

export const DashboardReferenceEditor: FC<Props> = ({ parent, id, references, onClose, onChange }) => {
  const [workspaceKey, setWorkspaceKey] = useState(parent.split('.')[0])
  const [selection, setSelection] = useState<{ id: string; dashboard: boolean; label: string } | null>(null)
  const [version, setVersion] = useState('')
  const [workspaces, areWorkspacesLoading] = usePackages({ kind: WORKSPACE_KIND, limit: 100 })
  const selectedWorkspace = workspaces.find(item => item.key === workspaceKey) ??
    (workspaceKey ? { key: workspaceKey, name: workspaceKey } : null)
  const catalog = useLibraries({ parentPackageId: workspaceKey.trim(), includeDescendants: true })
  const items = [
    ...catalog.libraries.map(item => ({
      id: item.libraryId,
      dashboard: false,
      label: `${item.name} · ${item.libraryId}`,
    })),
    ...catalog.dashboards.map(item => ({
      id: item.catalogItemId,
      dashboard: true,
      label: `${item.name} · ${item.catalogItemId} (Library Dashboard)`,
    })),
  ].filter(item => item.id !== id && !references.some(ref => (ref.libraryId ?? ref.dashboardId) === item.id))
  const libraries = useLibraryVersions(selection && !selection.dashboard ? selection.id : '')
  const dashboards = useDashboardVersions(selection?.dashboard ? selection.id : '')
  const error = catalog.error ?? libraries.error ?? dashboards.error
  const versions = selection?.dashboard ? dashboards.data ?? [] : libraries.versions
  const valid = selection?.dashboard
    ? !!parseDashboardVersion(version)?.revision
    : versions.some(item => item.version === version)

  const add = (): void => {
    if (!selection || !valid) {
      return
    }
    onChange([
      ...references,
      selection.dashboard
        ? { dashboardId: selection.id, version: version }
        : { libraryId: selection.id, version: version },
    ])
    onClose()
  }
  return (
    <DialogForm
      open
      onClose={onClose}
      width="440px"
      onSubmit={(event?: FormEvent) => {
        event?.preventDefault()
        add()
      }}
    >
      <DialogTitle>Add Reference</DialogTitle>
      <DialogContent>
        <Stack spacing={2} pt={1}>
          {error && <Alert severity="error">{getCatalogError(error)}</Alert>}
          <Autocomplete
            options={workspaces}
            loading={areWorkspacesLoading}
            value={selectedWorkspace}
            getOptionLabel={option => option.name}
            isOptionEqualToValue={(a, b) => a.key === b.key}
            onChange={(_, value) => {
              setWorkspaceKey(value?.key ?? '')
              setSelection(null)
              setVersion('')
            }}
            renderInput={params => <TextField {...params} required label="Workspace" />}
          />
          <Autocomplete
            options={items}
            loading={catalog.isLoading}
            disabled={!workspaceKey}
            value={selection}
            isOptionEqualToValue={(a, b) => a.id === b.id}
            onChange={(_, value) => {
              setSelection(value)
              setVersion('')
            }}
            renderInput={params => <TextField {...params} required label="Library or Library Dashboard" />}
          />
          <Autocomplete
            key={selection?.id}
            disabled={!selection}
            loading={libraries.isLoading || dashboards.isInitialLoading}
            freeSolo={!!selection?.dashboard}
            options={versions.map(item => item.version)}
            inputValue={version}
            onInputChange={(_, value) => setVersion(value)}
            renderInput={params => (
              <TextField
                {...params}
                required
                label={selection?.dashboard ? 'Revision (name@N)' : 'Library version'}
              />
            )}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <LoadingButton variant="contained" type="submit" disabled={!selection || !valid} data-testid="AddButton">
          Add
        </LoadingButton>
        <Button variant="outlined" onClick={onClose} data-testid="CancelButton">Cancel</Button>
      </DialogActions>
    </DialogForm>
  )
}
DashboardReferenceEditor.displayName = 'DashboardReferenceEditor'
