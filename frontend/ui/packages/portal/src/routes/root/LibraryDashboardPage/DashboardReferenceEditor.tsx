import { LoadingButton } from '@mui/lab'
import { Alert, Autocomplete, Button, DialogActions, DialogContent, DialogTitle, Stack, TextField } from '@mui/material'
import { type FC, type FormEvent, useState } from 'react'
import { useDebounce } from 'react-use'

import { DialogForm } from '@netcracker/qubership-apihub-ui-shared/components/DialogForm'
import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { type Package, WORKSPACE_KIND } from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import { DEFAULT_DEBOUNCE } from '@netcracker/qubership-apihub-ui-shared/utils/constants'
import { disableAutocompleteSearch } from '@netcracker/qubership-apihub-ui-shared/utils/mui'

import type { DashboardReference } from '@portal/entities/libraryDashboards'

import { getCatalogError } from '../catalog/catalogErrors'
import { useLibraryVersions } from '../LibraryPage/useLibraryVersions'
import { useLibraries } from '../useLibraries'
import { usePackage } from '../usePackage'
import { usePackages } from '../usePackages'
import { useDashboardVersions } from './api/useDashboardVersions'
import { parseDashboardVersion } from './dashboardPaths'

type Props = {
  parent: Key
  id: Key
  references: readonly DashboardReference[]
  onClose: () => void
  onChange: (refs: DashboardReference[]) => void
}

export const DashboardReferenceEditor: FC<Props> = ({ parent, id, references, onClose, onChange }) => {
  const [parentPackage] = usePackage({ packageKey: parent, showParents: true })
  const [workspace, setWorkspace] = useState<Package | null>()
  const [workspaceSearch, setWorkspaceSearch] = useState('')
  const [workspaceFilter, setWorkspaceFilter] = useState('')
  const [selection, setSelection] = useState<{ id: Key; dashboard: boolean; label: string } | null>(null)
  const [version, setVersion] = useState('')
  useDebounce(() => setWorkspaceFilter(workspaceSearch), DEFAULT_DEBOUNCE, [workspaceSearch])
  const [workspaces, areWorkspacesLoading, , workspacesError] = usePackages({
    kind: WORKSPACE_KIND,
    limit: 100,
    textFilter: workspaceFilter,
    suppressGlobalError: true,
  })
  const parentWorkspace = parentPackage?.kind === WORKSPACE_KIND
    ? parentPackage
    : parentPackage?.parents?.find(item => item.kind === WORKSPACE_KIND)
  const selectedWorkspace = workspace === undefined ? parentWorkspace ?? null : workspace
  const workspaceOptions = selectedWorkspace && !workspaces.some(item => item.key === selectedWorkspace.key)
    ? [selectedWorkspace, ...workspaces]
    : workspaces
  const catalog = useLibraries({ parentPackageId: selectedWorkspace?.key, includeDescendants: true })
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
  const error = workspacesError ?? catalog.error ?? libraries.error ?? dashboards.error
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
            options={workspaceOptions}
            loading={areWorkspacesLoading}
            value={selectedWorkspace}
            filterOptions={disableAutocompleteSearch}
            getOptionLabel={option => option.name}
            isOptionEqualToValue={(a, b) => a.key === b.key}
            onChange={(_, value) => {
              setWorkspace(value)
              setSelection(null)
              setVersion('')
            }}
            onInputChange={(_, value, reason) => setWorkspaceSearch(reason === 'input' ? value : '')}
            renderInput={params => <TextField {...params} required label="Workspace" />}
          />
          <Autocomplete
            options={items}
            loading={catalog.isLoading}
            disabled={!selectedWorkspace}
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
            freeSolo
            forcePopupIcon={!selection?.dashboard}
            options={versions.map(item => item.version)}
            value={version || null}
            onChange={(_, value) => setVersion(value ?? '')}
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
