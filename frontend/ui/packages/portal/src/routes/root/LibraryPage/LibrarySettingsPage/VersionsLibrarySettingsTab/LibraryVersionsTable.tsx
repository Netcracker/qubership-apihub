import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import { Alert, Box, Button } from '@mui/material'
import { type FC, memo, useCallback, useMemo, useRef } from 'react'

import { ButtonWithHint } from '@netcracker/qubership-apihub-ui-shared/components/Buttons/ButtonWithHint'
import {
  NAVIGATION_PLACEHOLDER_AREA,
  NO_SEARCH_RESULTS,
  Placeholder,
} from '@netcracker/qubership-apihub-ui-shared/components/Placeholder'
import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import type { Revision } from '@netcracker/qubership-apihub-ui-shared/entities/revisions'
import type { VersionStatus } from '@netcracker/qubership-apihub-ui-shared/entities/version-status'
import type { PackageVersion } from '@netcracker/qubership-apihub-ui-shared/entities/versions'
import { useIntersectionObserver } from '@netcracker/qubership-apihub-ui-shared/hooks/common/useIntersectionObserver'
import { DeleteIcon } from '@netcracker/qubership-apihub-ui-shared/icons/DeleteIcon'
import { isNotEmpty } from '@netcracker/qubership-apihub-ui-shared/utils/arrays'

import { type LibraryVersion, LibraryVersionSortBy, LibraryVersionSortOrder, type MavenLibraryDto } from '@portal/entities/libraries'
import { VersionHistoryTable } from '@portal/routes/root/PortalPage/VersionHistoryTable'
import { canManageLibraryVersion, NO_VERSION_PERMISSION_HINT } from '../../libraryPermissions'
import { getLibraryVersionPath } from '../../LibraryVersionPage/libraryVersion'
import { toLibraryVersionOption } from '../../LibraryVersionPage/libraryVersionOptions'
import { usePagedLibraryVersions } from '../../useLibraryVersions'

type LibraryVersionsTableProps = Readonly<{
  library: MavenLibraryDto
  onDelete: (version: LibraryVersion) => void
  onEdit: (version: LibraryVersion) => void
  searchValue: string
  status: VersionStatus | undefined
  isDeleting: boolean
}>

export const LibraryVersionsTable: FC<LibraryVersionsTableProps> = memo<LibraryVersionsTableProps>(({
  library,
  onDelete,
  onEdit,
  searchValue,
  status,
  isDeleting,
}) => {
  const textFilter = searchValue.trim()
  const { versions, isLoading, error, hasNextPage, isFetching, fetchNextPage } = usePagedLibraryVersions({
    libraryId: library.libraryId,
    status: status,
    textFilter: textFilter,
    sortBy: LibraryVersionSortBy.CREATED_AT,
    sortOrder: LibraryVersionSortOrder.DESC,
  })
  const ref = useRef<HTMLDivElement>(null)
  const canLoadMore = !!hasNextPage && !error
  useIntersectionObserver(ref, isFetching, canLoadMore, fetchNextPage)

  const rows = useMemo(() => versions.map(toLibraryVersionOption), [versions])
  const versionsByKey = useMemo(
    () => new Map<Key, LibraryVersion>(versions.map(version => [version.version, version])),
    [versions],
  )

  const getVersionPath = useCallback(
    (version: Key) => getLibraryVersionPath(library.libraryId, version),
    [library.libraryId],
  )

  const actionsCell = useCallback((item: PackageVersion | Revision) => {
    const version = versionsByKey.get('key' in item ? item.key : item.version)
    if (!version) {
      return null
    }

    return (
      <VersionHistoryActions
        version={version}
        library={library}
        onEdit={onEdit}
        onDelete={onDelete}
        isDeleting={isDeleting}
      />
    )
  }, [versionsByKey, library, isDeleting, onEdit, onDelete])

  return (
    <>
      {error && (
        <Alert
          severity="error"
          action={hasNextPage && (
            <Button color="inherit" size="small" disabled={isFetching} onClick={() => void fetchNextPage()}>
              Retry
            </Button>
          )}
        >
          {error.message}
        </Alert>
      )}
      <Placeholder
        invisible={isNotEmpty(versions) || isLoading || !!error}
        area={NAVIGATION_PLACEHOLDER_AREA}
        message={textFilter ? NO_SEARCH_RESULTS : 'No versions to display'}
      >
        <VersionHistoryTable
          value={rows}
          packageKey={library.libraryId}
          refObject={ref}
          hasNextPage={canLoadMore}
          isLoading={isLoading}
          getVersionPath={getVersionPath}
          actionsCell={actionsCell}
        />
      </Placeholder>
    </>
  )
})
LibraryVersionsTable.displayName = 'LibraryVersionsTable'

type VersionHistoryActionsProps = Readonly<{
  version: LibraryVersion
  library: MavenLibraryDto
  onEdit: (version: LibraryVersion) => void
  onDelete: (version: LibraryVersion) => void
  isDeleting: boolean
}>

const VersionHistoryActions: FC<VersionHistoryActionsProps> = memo<VersionHistoryActionsProps>(({
  version,
  library,
  onEdit,
  onDelete,
  isDeleting,
}) => {
  const actionsDisabled = !canManageLibraryVersion(library, version.status)

  return (
    <Box display="flex" justifyContent="flex-end" gap={1}>
      <ButtonWithHint
        aria-label={`Edit version ${version.version}`}
        disabled={actionsDisabled}
        disableHint={false}
        hint={actionsDisabled ? NO_VERSION_PERMISSION_HINT : 'Edit'}
        size="small"
        sx={{ visibility: 'hidden', height: '20px', color: 'text.secondary' }}
        className="hoverable"
        startIcon={<EditOutlinedIcon sx={{ color: actionsDisabled ? 'action.disabled' : 'text.secondary' }} />}
        onClick={() => onEdit(version)}
        data-testid="EditButton"
      />
      <ButtonWithHint
        aria-label={`Delete version ${version.version}`}
        disabled={isDeleting || actionsDisabled}
        disableHint={false}
        hint={actionsDisabled ? NO_VERSION_PERMISSION_HINT : 'Delete'}
        size="small"
        sx={{ visibility: 'hidden', height: '20px', color: 'text.secondary' }}
        className="hoverable"
        startIcon={<DeleteIcon color="currentColor" />}
        onClick={() => onDelete(version)}
        data-testid="DeleteButton"
      />
    </Box>
  )
})
VersionHistoryActions.displayName = 'VersionHistoryActions'
