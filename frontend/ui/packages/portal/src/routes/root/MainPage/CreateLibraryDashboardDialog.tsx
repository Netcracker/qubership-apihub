import { type FC, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'

import { PackageDialogForm } from '@netcracker/qubership-apihub-ui-shared/components/Forms/PackageDialogForm'
import { DASHBOARD_KIND, GROUP_KIND, type Package } from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import { getCatalogError } from '../catalog/catalogErrors'
import { useCreateDashboard } from '../LibraryDashboardPage/api/useDashboardMutations'
import { toDashboardCreate } from '../LibraryDashboardPage/dashboardCreation'
import { getDashboardPath } from '../LibraryDashboardPage/dashboardPaths'
import { usePackages } from '../usePackages'
import { useSelectedWorkspaceContexts } from './MainPageProvider'

type Props = { parentPackage: Package; onClose: () => void }

export const CreateLibraryDashboardDialog: FC<Props> = ({ parentPackage, onClose }) => {
  const [workspace] = useSelectedWorkspaceContexts()
  const [filter, setFilter] = useState('')
  const [groups, loading] = usePackages({
    kind: GROUP_KIND,
    parentId: workspace?.key,
    showAllDescendants: true,
    textFilter: filter,
  })
  const { createDashboard, dashboard, error, isLoading } = useCreateDashboard()
  const navigate = useNavigate()
  const aliasInput = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (error instanceof HttpError && error.code === '3004') {
      aliasInput.current?.focus()
    }
  }, [error])
  useEffect(() => {
    if (dashboard) {
      onClose()
      navigate(getDashboardPath(dashboard.dashboardId))
    }
  }, [dashboard, onClose, navigate])

  return (
    <PackageDialogForm
      open
      setOpen={onClose}
      title="Create Library Dashboard"
      kind={DASHBOARD_KIND}
      currentWorkspace={workspace}
      parentPackage={parentPackage}
      packages={groups}
      arePackagesLoading={loading}
      packageSearch={filter}
      onPackageSearch={setFilter}
      isLoading={isLoading}
      submitText="Create"
      aliasInputRef={aliasInput}
      submitError={error && new Error(getCatalogError(error))}
      onSubmit={value => createDashboard(toDashboardCreate(value, parentPackage.key))}
    />
  )
}
CreateLibraryDashboardDialog.displayName = 'CreateLibraryDashboardDialog'
