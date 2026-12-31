import { Alert, Box, Grid, styled, Typography } from '@mui/material'
import { type FC, memo, useEffect, useState } from 'react'
import { useNavigate } from 'react-router'

import { BodyCard } from '@netcracker/qubership-apihub-ui-shared/components/BodyCard'
import { ButtonWithHint } from '@netcracker/qubership-apihub-ui-shared/components/Buttons/ButtonWithHint'
import { ConfirmationDialog } from '@netcracker/qubership-apihub-ui-shared/components/ConfirmationDialog/ConfirmationDialog'
import {
  CREATE_AND_UPDATE_PACKAGE_PERMISSION,
  DELETE_PACKAGE_PERMISSION,
} from '@netcracker/qubership-apihub-ui-shared/entities/package-permissions'
import { PRIVATE_PACKAGE_ROLE, WORKSPACE_KIND } from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import { DeleteIcon } from '@netcracker/qubership-apihub-ui-shared/icons/DeleteIcon'

import { getCatalogError } from '@portal/routes/root/catalog/catalogErrors'
import { getCatalogRoleLabel } from '@portal/routes/root/catalog/catalogRoleLabel'
import { TitledValue } from '@portal/components/TitledValue'
import { getGroupPath, getWorkspacePath } from '@portal/routes/NavigationProvider'
import { useShowSuccessNotification } from '@portal/routes/root/BasePage/Notification'
import { hasLibraryPermission } from '@portal/routes/root/LibraryPage/libraryPermissions'
import type { LibrarySettingsTabProps } from '@portal/routes/root/LibraryPage/LibrarySettingsPage/library-settings'
import { useDeleteLibrary } from '@portal/routes/root/useLibrary'
import { usePackage } from '@portal/routes/root/usePackage'

type GeneralLibrarySettingsTabViewerProps = LibrarySettingsTabProps & Readonly<{ onEdit: () => void }>

export const GeneralLibrarySettingsTabViewer: FC<GeneralLibrarySettingsTabViewerProps> = memo(
  ({ library, onEdit }) => {
    const [parent] = usePackage({ packageKey: library.parentPackageId ?? '' })
    const [isDeleteOpen, setDeleteOpen] = useState(false)
    const { deleteLibrary, isLoading, isSuccess, error } = useDeleteLibrary(library.libraryId)
    const navigate = useNavigate()
    const showSuccessNotification = useShowSuccessNotification()
    const defaultRole = library.defaultRole ?? 'viewer'
    const roleLabel = getCatalogRoleLabel(defaultRole)

    useEffect(() => {
      if (isSuccess) {
        showSuccessNotification({ message: 'Library has been deleted' })
        if (parent) {
          navigate(parent.kind === WORKSPACE_KIND
            ? getWorkspacePath({ workspaceKey: parent.key })
            : getGroupPath({ groupKey: parent.key }))
        } else {
          navigate('/portal')
        }
      }
    }, [isSuccess, parent, navigate, showSuccessNotification])

    return (
      <>
        <BodyCard
          header="General"
          action={
            <GeneralActions>
              <ButtonWithHint
                variant="outlined"
                title="Edit"
                disabled={isLoading || !hasLibraryPermission(library, CREATE_AND_UPDATE_PACKAGE_PERMISSION)}
                disableHint={hasLibraryPermission(library, CREATE_AND_UPDATE_PACKAGE_PERMISSION)}
                hint="You do not have permission to edit the library"
                onClick={onEdit}
                data-testid="EditButton"
              />
              <ButtonWithHint
                variant="outlined"
                color="error"
                startIcon={<DeleteIcon />}
                title="Delete"
                disabled={isLoading || !hasLibraryPermission(library, DELETE_PACKAGE_PERMISSION)}
                disableHint={hasLibraryPermission(library, DELETE_PACKAGE_PERMISSION)}
                hint="You do not have permission to delete the library"
                onClick={() => setDeleteOpen(true)}
                data-testid="DeleteButton"
              />
            </GeneralActions>
          }
          body={
            <>
              {error && <Alert severity="error" sx={{ mb: 2 }}>{getCatalogError(error)}</Alert>}
              <Grid container spacing={3}>
                <Grid item xs={12} md={6}>
                  <TitledValue title="Library Name" value={library.name} data-testid="LibraryNameContent" />
                </Grid>
                <Grid item xs={12} md={6}>
                  <TitledValue title="Alias" value={library.alias} data-testid="AliasContent" />
                </Grid>
                <Grid item xs={12} md={6}>
                  <TitledValue
                    title="Maven GroupId"
                    value={library.coordinates.groupId}
                    data-testid="MavenGroupIdContent"
                  />
                </Grid>
                <Grid item xs={12} md={6}>
                  <TitledValue
                    title="Parent Group"
                    value={parent?.name ?? library.parentPackageId ?? '—'}
                    data-testid="ParentGroupContent"
                  />
                </Grid>
                <Grid item xs={12} md={6}>
                  <TitledValue
                    title="Maven ArtifactId"
                    value={library.coordinates.artifactId}
                    data-testid="MavenArtifactIdContent"
                  />
                </Grid>
                <Grid item xs={12} md={6}>
                  <TitledValue
                    title="Maven Repository Name"
                    value={library.repository}
                    data-testid="MavenRepositoryNameContent"
                  />
                </Grid>
                <Grid item xs={12}>
                  <TitledValue
                    title="Library Visibility"
                    value={library.defaultRole === PRIVATE_PACKAGE_ROLE
                      ? 'Private'
                      : `Public (default role - ${roleLabel})`}
                    data-testid="PackageVisibilityContent"
                  />
                </Grid>
                <Grid item xs={12}>
                  <Typography variant="subtitle2">Description</Typography>
                  <Description variant="body2" data-testid="DescriptionContent">
                    {library.description || '—'}
                  </Description>
                </Grid>
              </Grid>
            </>
          }
        />
        <ConfirmationDialog
          open={isDeleteOpen}
          title={`Delete Library ${library.name}?`}
          message="The library and all its versions will be deleted."
          loading={isLoading}
          confirmButtonName="Delete"
          onConfirm={deleteLibrary}
          onCancel={() => {
            if (!isLoading) {
              setDeleteOpen(false)
            }
          }}
        />
      </>
    )
  },
)
GeneralLibrarySettingsTabViewer.displayName = 'GeneralLibrarySettingsTabViewer'

const GeneralActions = styled(Box)(({ theme }) => ({ display: 'flex', gap: theme.spacing(1) }))
const Description = styled(Typography)({ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' })
