import { Box, Button, styled, Typography } from '@mui/material'
import { type FC, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router'

import { useDocumentTitle } from '@netcracker/qubership-apihub-ui-shared/hooks/common/useDocumentTitle'
import { ErrorPage } from '@netcracker/qubership-apihub-ui-shared/components/ErrorPage'
import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { LayoutWithToolbar } from '@netcracker/qubership-apihub-ui-shared/components/PageLayouts/LayoutWithToolbar'
import { CONTENT_PLACEHOLDER_AREA, Placeholder } from '@netcracker/qubership-apihub-ui-shared/components/Placeholder'
import { Toolbar } from '@netcracker/qubership-apihub-ui-shared/components/Toolbar'
import { ToolbarTitle } from '@netcracker/qubership-apihub-ui-shared/components/ToolbarTitle'

import { LibrarySettingsButton } from '@portal/components/LibrarySettingsButton'
import { LibraryVersionSortBy, LibraryVersionSortOrder } from '@portal/entities/libraries'
import { PAGE_TITLES } from '@portal/routes/pageTitles'

import { useLibrary } from '../useLibrary'
import { LibraryBreadcrumbs } from './LibraryBreadcrumbs'
import { getManageableVersionStatuses } from './libraryPermissions'
import { getLibraryVersionPath } from './LibraryVersionPage/libraryVersion'
import { PublishLibraryDialog } from './PublishLibraryDialog'
import { usePagedLibraryVersions } from './useLibraryVersions'

export const LibraryPage: FC = () => {
  const [isPublishOpen, setPublishOpen] = useState(false)
  const { libraryId } = useParams()
  const navigate = useNavigate()
  const { library, isLoading, error } = useLibrary(libraryId)
  useDocumentTitle(PAGE_TITLES.library(library?.name))
  const { versions, isLoading: areVersionsLoading, error: versionsError } = usePagedLibraryVersions({
    libraryId: libraryId ?? '',
    limit: 1,
    sortBy: LibraryVersionSortBy.CREATED_AT,
    sortOrder: LibraryVersionSortOrder.DESC,
    enabled: !!library,
  })

  if (isLoading || areVersionsLoading) {
    return <LoadingIndicator />
  }

  if (!library) {
    return (
      <ErrorPage
        title={error ? 'Unable to load library' : 'Library not found'}
        message={error?.message}
        homePath="/portal"
      />
    )
  }

  if (versionsError) {
    return <ErrorPage title="Unable to load library versions" message={versionsError.message} homePath="/portal" />
  }
  if (versions.length && !isPublishOpen) {
    return <Navigate to={getLibraryVersionPath(library.libraryId, versions[0].version)} replace />
  }

  return (
    <>
      <LayoutWithToolbar
        toolbar={
          <Toolbar
            data-testid="LibraryToolbar"
            breadcrumbs={<LibraryBreadcrumbs library={library} />}
            header={<ToolbarTitle value={library.name} />}
            action={<LibrarySettingsButton libraryId={library.libraryId} visible />}
          />
        }
        body={
          <Placeholder
            invisible={false}
            area={CONTENT_PLACEHOLDER_AREA}
            data-testid="LibraryEmptyState"
            message={
              <EmptyLibrary as="main">
                <EmptyLibraryMessage variant="h5">The library is empty.</EmptyLibraryMessage>
                <Button
                  variant="contained"
                  disabled={!getManageableVersionStatuses(library).length}
                  onClick={() => setPublishOpen(true)}
                  data-testid="PublishLibraryButton"
                >
                  Publish
                </Button>
              </EmptyLibrary>
            }
          />
        }
      />
      {isPublishOpen && (
        <PublishLibraryDialog
          library={library}
          onClose={() => setPublishOpen(false)}
          onPublished={version => navigate(getLibraryVersionPath(library.libraryId, version), { replace: true })}
        />
      )}
    </>
  )
}
LibraryPage.displayName = 'LibraryPage'

const EmptyLibraryMessage = styled(Typography)(({ theme }) => ({
  fontSize: theme.typography.pxToRem(20),
}))

const EmptyLibrary = styled(Box)(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: theme.spacing(2),
  textAlign: 'center',
}))
