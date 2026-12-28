import type { FC } from 'react'
import React, { memo, useCallback, useEffect, useMemo, useRef } from 'react'
import { Box, Button } from '@mui/material'
import { useTextSearchParam } from '../useTextSearchParam'
import type { TableMode } from '../useTableMode'
import { FLAT_TABLE_MODE, TREE_TABLE_MODE, useTableMode } from '../useTableMode'
import { usePackage } from '../usePackage'
import { CreatePackageDialog } from './CreatePackageDialog'
import { useIsPrivateMainPage, useIsWorkspacesPage } from './useMainPage'
import { usePrivateWorkspace } from './MainPageSubpages/PrivatePage/usePrivateWorkspaceUser'
import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { useSuperAdminCheck } from '@netcracker/qubership-apihub-ui-shared/hooks/user-roles/useSuperAdminCheck'
import { useSetSearchParams } from '@netcracker/qubership-apihub-ui-shared/hooks/searchparams/useSetSearchParams'
import { useEventBus } from '@portal/routes/EventBusProvider'
import { DASHBOARD_KIND, GROUP_KIND, PACKAGE_KIND, WORKSPACE_KIND } from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import { CREATE_AND_UPDATE_PACKAGE_PERMISSION } from '@netcracker/qubership-apihub-ui-shared/entities/package-permissions'
import { SearchBar } from '@netcracker/qubership-apihub-ui-shared/components/SearchBar'
import { PackageSettingsButton } from '@portal/components/PackageSettingsButton'
import { DropdownButton } from '@portal/components/DropdownButton'
import { SelectorWithIcons } from '@netcracker/qubership-apihub-ui-shared/components/SelectorWithIcons'
import { TreeIcon } from '@netcracker/qubership-apihub-ui-shared/icons/TreeIcon'
import { ListIcon } from '@netcracker/qubership-apihub-ui-shared/icons/ListIcon'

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
  const defaultViewMode = hideViewSelector ? FLAT_TABLE_MODE : TREE_TABLE_MODE
  const [viewMode] = useTableMode(defaultViewMode)
  const viewModeBeforeSearchRef = useRef<TableMode | null>(null)

  useEffect(() => {
    viewModeBeforeSearchRef.current = null
  }, [rootPackageKey])

  // A navigation that drops the text from the URL ends the search too.
  useEffect(() => {
    if (!textFilter) {
      viewModeBeforeSearchRef.current = null
    }
  }, [textFilter])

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
