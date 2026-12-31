import React, { type FC, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Box, Button } from '@mui/material'

import { useLibrariesBackendEnabled } from '@netcracker/qubership-apihub-ui-shared/features/system-extensions/useSystemExtensions'
import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { useSuperAdminCheck } from '@netcracker/qubership-apihub-ui-shared/hooks/user-roles/useSuperAdminCheck'
import { useSetSearchParams } from '@netcracker/qubership-apihub-ui-shared/hooks/searchparams/useSetSearchParams'
import { DASHBOARD_KIND, GROUP_KIND, PACKAGE_KIND, WORKSPACE_KIND } from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import { CREATE_AND_UPDATE_PACKAGE_PERMISSION } from '@netcracker/qubership-apihub-ui-shared/entities/package-permissions'
import { SearchBar } from '@netcracker/qubership-apihub-ui-shared/components/SearchBar'
import { SelectorWithIcons } from '@netcracker/qubership-apihub-ui-shared/components/SelectorWithIcons'
import { TreeIcon } from '@netcracker/qubership-apihub-ui-shared/icons/TreeIcon'
import { ListIcon } from '@netcracker/qubership-apihub-ui-shared/icons/ListIcon'

import { CatalogItemKinds } from '@portal/entities/libraries'
import { useEventBus } from '@portal/routes/EventBusProvider'
import { PackageSettingsButton } from '@portal/components/PackageSettingsButton'
import { DropdownButton } from '@portal/components/DropdownButton'

import { useTextSearchParam } from '../useTextSearchParam'
import { FLAT_TABLE_MODE, type TableMode, TREE_TABLE_MODE, useTableMode } from '../useTableMode'
import { usePackage } from '../usePackage'
import { CreatePackageDialog } from './CreatePackageDialog'
import { CreateLibraryDashboardDialog } from './CreateLibraryDashboardDialog'
import { CreateLibraryDialog } from './CreateLibraryDialog'
import { useIsPrivateMainPage, useIsWorkspacesPage } from './useMainPage'
import { usePrivateWorkspace } from './MainPageSubpages/PrivatePage/usePrivateWorkspaceUser'

type PackagesFiltererProps = Readonly<{
  hideViewSelector: boolean
  hideSearchBar: boolean
  rootPackageKey?: Key
}>

export const PackagesFilterer: FC<PackagesFiltererProps> = memo<PackagesFiltererProps>(({
  rootPackageKey,
  hideViewSelector = false,
  hideSearchBar = false,
}) => {
  const isSuperAdmin = useSuperAdminCheck()
  const isWorkspacesPage = useIsWorkspacesPage()
  const isPrivatePage = useIsPrivateMainPage()
  const setSearchParams = useSetSearchParams()
  const [textFilter] = useTextSearchParam()
  const [createDashboardOpen, setCreateDashboardOpen] = useState(false)
  const [isCreateLibraryOpen, setCreateLibraryOpen] = useState(false)
  const areLibrariesEnabled = useLibrariesBackendEnabled()
  const defaultViewMode = hideViewSelector ? FLAT_TABLE_MODE : TREE_TABLE_MODE
  const [viewMode] = useTableMode(defaultViewMode)
  const viewModeBeforeSearchRef = useRef<TableMode | null>(null)

  useEffect(() => {
    viewModeBeforeSearchRef.current = null
  }, [rootPackageKey])

  const [packageObject] = usePackage({ packageKey: rootPackageKey })
  const { showCreatePackageDialog } = useEventBus()
  const isWorkspace = packageObject?.kind === WORKSPACE_KIND
  const isGroup = packageObject?.kind === GROUP_KIND

  const [workspaceId] = usePrivateWorkspace()
  const isPrivateWorkspace = useMemo(() =>
      workspaceId === packageObject?.key || isPrivatePage,
    [isPrivatePage, packageObject?.key, workspaceId],
  )

  const showCreateWorkspaceDialogHandle = useCallback(() => showCreatePackageDialog({
    kind: WORKSPACE_KIND,
    parentPackageKey: rootPackageKey!,
  }), [rootPackageKey, showCreatePackageDialog])
  const showCreateGroupDialogHandle = useCallback(() => showCreatePackageDialog({
    kind: GROUP_KIND,
    parentPackageKey: rootPackageKey!,
  }), [rootPackageKey, showCreatePackageDialog])
  const showCreatePackageDialogHandle = useCallback(() => showCreatePackageDialog({
    kind: PACKAGE_KIND,
    parentPackageKey: rootPackageKey!,
  }), [rootPackageKey, showCreatePackageDialog])
  const showCreateDashboardDialogHandle = useCallback(() => showCreatePackageDialog({
    kind: DASHBOARD_KIND,
    parentPackageKey: rootPackageKey!,
  }), [rootPackageKey, showCreatePackageDialog])

  const CREATE_BUTTON_OPTIONS = [
    { key: GROUP_KIND, label: 'Group', method: showCreateGroupDialogHandle, 'data-testid': 'GroupMenuItem' },
    { key: PACKAGE_KIND, label: 'Package', method: showCreatePackageDialogHandle, 'data-testid': 'PackageMenuItem' },
    // Keep Create -> Library gated on extension registration: the Java processor version is stored only in memory
    // and is absent after a libraries-backend restart until a worker polls.
    ...(areLibrariesEnabled
      ? [{
        key: CatalogItemKinds.LIBRARY,
        label: 'Library',
        method: () => setCreateLibraryOpen(true),
        disabled: !packageObject,
        'data-testid': 'LibraryMenuItem',
      }, {
        key: 'library-dashboard',
        label: 'Library Dashboard',
        method: () => setCreateDashboardOpen(true),
        disabled: !packageObject,
        'data-testid': 'LibraryDashboardMenuItem',
      }]
      : []),
    { key: DASHBOARD_KIND, label: 'Dashboard', method: showCreateDashboardDialogHandle, 'data-testid': 'DashboardMenuItem' },
  ]

  const hasCreatePackagePermission = useMemo(
    () => !!packageObject?.permissions?.includes(CREATE_AND_UPDATE_PACKAGE_PERMISSION),
    [packageObject],
  )

  return (
    <>
      {!hideSearchBar && <SearchBar
        placeholder="Search package"
        value={textFilter}
        onValueChange={text => {
          if (!text) {
            const view = viewModeBeforeSearchRef.current ?? viewMode
            viewModeBeforeSearchRef.current = null
            setSearchParams({ text: text, view: view === defaultViewMode ? '' : view }, { replace: true })
          } else {
            if (viewModeBeforeSearchRef.current === null) {
              viewModeBeforeSearchRef.current = viewMode
            }
            setSearchParams({ text: text, view: FLAT_TABLE_MODE }, { replace: true })
          }
        }}
        data-testid="SearchPackages"
      />
      }
      {!hideViewSelector && <TableViewSelector/>}
      {(isWorkspace || isGroup) && (!isPrivateWorkspace || isSuperAdmin) && rootPackageKey && (
        <Box>
          <PackageSettingsButton packageKey={rootPackageKey} packageKind={packageObject?.kind}/>
        </Box>
      )}
      {rootPackageKey && (
        <DropdownButton
          disabled={!hasCreatePackagePermission}
          disableHint={hasCreatePackagePermission}
          hint="You do not have permission to create packages"
          label="Create"
          options={CREATE_BUTTON_OPTIONS}
          data-testid="CreatePackageMenuButton"
        />
      )}
      {isWorkspacesPage && isSuperAdmin && (
        <Button variant="contained" onClick={showCreateWorkspaceDialogHandle} data-testid="CreateWorkspaceButton">
          Create
        </Button>
      )}
      <CreatePackageDialog/>
      {createDashboardOpen && packageObject && <CreateLibraryDashboardDialog
        parentPackage={packageObject}
        onClose={() => setCreateDashboardOpen(false)}
      />}
      {isCreateLibraryOpen && packageObject && <CreateLibraryDialog
        parentPackage={packageObject}
        onClose={() => setCreateLibraryOpen(false)}
      />}
    </>
  )
})

const TableViewSelector: FC = memo(() => {
  const [viewMode, setViewMode] = useTableMode(TREE_TABLE_MODE)
  const setSearchParams = useSetSearchParams()
  const [textFilter] = useTextSearchParam()

  return (
    <SelectorWithIcons<TableMode>
      mode={viewMode}
      disabled={!!textFilter}
      firstIcon={<TreeIcon/>}
      firstValue={TREE_TABLE_MODE}
      firstTooltip="Tree view"
      secondIcon={<ListIcon/>}
      secondValue={FLAT_TABLE_MODE}
      secondTooltip="List view"
      firstTestId="TreeTableModeButton"
      secondTestId="FlatTableModeButton"
      onChange={(_, newAlignment) => {
        if (newAlignment) {
          setViewMode(newAlignment)
          newAlignment === TREE_TABLE_MODE
            ? setSearchParams({ view: '' }, { replace: true })
            : setSearchParams({ view: newAlignment }, { replace: true })
        }
      }}
    />
  )
})
