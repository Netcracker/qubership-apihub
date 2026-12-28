import { Alert } from '@mui/material'
import { type FC, useEffect, useRef, useState } from 'react'
import { FormProvider, useForm } from 'react-hook-form'
import { useNavigate } from 'react-router'

import {
  CatalogItemDialogForm,
  type CatalogItemDialogFormValues,
} from '@netcracker/qubership-apihub-ui-shared/components/Forms/CatalogItemDialogForm'
import { GROUP_KIND, type Package } from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import { useShowSuccessNotification } from '../BasePage/Notification'
import { CatalogErrorCodes } from '../catalog/catalogErrorCodes'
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
  const { createDashboard, dashboard, error, isLoading, clearError } = useCreateDashboard()
  const navigate = useNavigate()
  const showSuccessNotification = useShowSuccessNotification()
  const aliasInput = useRef<HTMLInputElement>(null)
  const form = useForm<CatalogItemDialogFormValues>({
    defaultValues: {
      name: '',
      alias: '',
      description: '',
      parentGroup: parentPackage.key,
      isPrivate: false,
    },
    mode: 'onChange',
  })
  const { watch, handleSubmit } = form
  const name = watch('name')
  const aliasError = error instanceof HttpError && error.code === CatalogErrorCodes.CATALOG_ID_CONFLICT ? error : null

  useEffect(() => {
    if (aliasError) {
      aliasInput.current?.focus()
    }
  }, [aliasError])

  useEffect(() => {
    if (!error || isLoading) {
      return
    }
    const subscription = watch(() => clearError())
    return () => subscription.unsubscribe()
  }, [watch, error, isLoading, clearError])

  useEffect(() => {
    if (dashboard) {
      showSuccessNotification({ message: 'Library dashboard has been created' })
      onClose()
      navigate(getDashboardPath(dashboard.dashboardId))
    }
  }, [dashboard, onClose, navigate, showSuccessNotification])

  return (
    <FormProvider {...form}>
      <CatalogItemDialogForm
        open
        setOpen={() => {
          if (!isLoading) {
            onClose()
          }
        }}
        title="Create Library Dashboard"
        currentWorkspace={workspace}
        parentPackage={parentPackage}
        packages={groups}
        arePackagesLoading={loading}
        packageSearch={filter}
        onPackageSearch={setFilter}
        isLoading={isLoading}
        submitDisabled={!name.trim()}
        submitText="Create"
        aliasInputRef={aliasInput}
        submitError={aliasError && new Error(getCatalogError(aliasError))}
        formError={error && !aliasError && <Alert severity="error">{getCatalogError(error)}</Alert>}
        onSubmit={handleSubmit(value => {
          if (!isLoading && value.name.trim()) {
            createDashboard(toDashboardCreate({ ...value, packageVisibility: value.isPrivate }, parentPackage.key))
          }
        })}
      />
    </FormProvider>
  )
}
CreateLibraryDashboardDialog.displayName = 'CreateLibraryDashboardDialog'
