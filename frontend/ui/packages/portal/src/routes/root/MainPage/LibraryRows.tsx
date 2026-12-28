import { Alert, Box, Button, IconButton, Link, styled, TableCell, TableRow, Tooltip, Typography } from '@mui/material'
import { type FC, type ReactNode, useMemo } from 'react'
import { NavLink } from 'react-router'

import { StatusMarker } from '@netcracker/qubership-apihub-ui-shared/components/StatusMarker'
import { TextWithOverflowTooltip } from '@netcracker/qubership-apihub-ui-shared/components/TextWithOverflowTooltip'
import type { Package } from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import { LayersIcon } from '@netcracker/qubership-apihub-ui-shared/icons/LayersIcon'
import { getBwcData } from '@netcracker/qubership-apihub-ui-shared/utils/change-severities'
import { getTooltipMessage } from '@netcracker/qubership-apihub-ui-shared/utils/tooltip-message'

import { DashboardIcon } from '@netcracker/qubership-apihub-ui-shared/icons/DashboardIcon'

import { LibrarySettingsButton } from '@portal/components/LibrarySettingsButton'
import type { CatalogItemDto, LibraryCatalogItem } from '@portal/entities/libraries'
import { getLibraryPath } from '@portal/routes/root/LibraryPage/LibraryVersionPage/libraryVersion'
import { FavoriteIconButton } from '@portal/routes/root/MainPage/FavoriteIconButton'
import { useDisfavorLibrary, useFavorLibrary } from '@portal/routes/root/useLibrary'
import { getDashboardPath } from '../LibraryDashboardPage/dashboardPaths'

type LibraryRowsProps = {
  dashboards: readonly CatalogItemDto[]
  libraries: readonly LibraryCatalogItem[]
  columns: readonly string[]
  error: Error | null
  onRetry?: () => void
  level?: number
  tree?: boolean
  parents?: readonly Package[]
}

export const LibraryRows: FC<LibraryRowsProps> = (
  { libraries, dashboards, columns, error, onRetry, level = 0, tree = false, parents = [] },
) => {
  const parentsById = useMemo(() => new Map(parents.map(parent => [parent.key, parent])), [parents])
  const { favorLibrary, isLoading: isFavoring, libraryId: favoringLibraryId } = useFavorLibrary()
  const { disfavorLibrary, isLoading: isDisfavoring, libraryId: disfavoringLibraryId } = useDisfavorLibrary()
  const isUpdatingFavorite = isFavoring || isDisfavoring

  const renderCell = (column: string, library: LibraryCatalogItem | CatalogItemDto): ReactNode => {
    const dashboard = 'catalogItemId' in library
    const id = dashboard ? library.catalogItemId : library.libraryId
    const label = dashboard ? 'Library Dashboard' : 'library'
    switch (column) {
      case 'favorite':
        return (
          <IconButton
            size="small"
            aria-label={library.isFavorite ? `Remove ${label} from favorites` : `Add ${label} to favorites`}
            disabled={isUpdatingFavorite}
            onClick={() => {
              if (isUpdatingFavorite) {
                return
              }
              if (library.isFavorite) {
                disfavorLibrary(id)
              } else {
                favorLibrary(id)
              }
            }}
          >
            <FavoriteIconButton
              isFavorite={library.isFavorite}
              isFetching={(isFavoring && favoringLibraryId === id) ||
                (isDisfavoring && disfavoringLibraryId === id)}
            />
          </IconButton>
        )
      case 'name': {
        return (
          <LibraryName $tree={tree} $level={level}>
            {dashboard ? <DashboardIcon /> : <LayersIcon />}
            <TextWithOverflowTooltip tooltipText={library.name}>
              <Link
                component={NavLink}
                to={dashboard ? getDashboardPath(id) : getLibraryPath(id)}
              >
                {library.name}
              </Link>
            </TextWithOverflowTooltip>
            <LibraryActions>
              {dashboard ? <LibrarySettingsButton dashboardId={id} /> : <LibrarySettingsButton libraryId={id} />}
            </LibraryActions>
          </LibraryName>
        )
      }
      case 'lastVersion': {
        const version = library.lastReleaseVersionDetails?.version ?? '―'
        return <TextWithOverflowTooltip tooltipText={version}>{version}</TextWithOverflowTooltip>
      }
      case 'bwcErrors': {
        const bwcData = getBwcData(library.lastReleaseVersionDetails?.summary)
        if (!bwcData) {
          return undefined
        }
        return (
          <Tooltip placement="right" title={getTooltipMessage(bwcData)}>
            <LibraryBwcStatus>
              <StatusMarker value={bwcData.type} />
              <Typography noWrap variant="inherit">{bwcData.count}</Typography>
            </LibraryBwcStatus>
          </Tooltip>
        )
      }
      case 'id':
        return <TextWithOverflowTooltip tooltipText={id}>{id}</TextWithOverflowTooltip>
      case 'description':
        return (
          <TextWithOverflowTooltip tooltipText={library.description}>{library.description}</TextWithOverflowTooltip>
        )
      case 'group': {
        const parent = library.parentPackageId ? parentsById.get(library.parentPackageId) : undefined
        const path = parent
          ? [...(parent.parents ?? []), parent].map(item => item.name).join(' / ')
          : library.parentPackageId
        return <TextWithOverflowTooltip tooltipText={path}>{path}</TextWithOverflowTooltip>
      }
      default:
        return undefined
    }
  }

  return (
    <>
      {error && (
        <TableRow>
          <TableCell colSpan={columns.length}>
            <Alert
              severity="error"
              action={onRetry && <Button color="inherit" size="small" onClick={onRetry}>Retry</Button>}
            >
              Catalog items could not be loaded. {error.message}
            </Alert>
          </TableCell>
        </TableRow>
      )}
      {[...libraries, ...dashboards].map(library => {
        const id = 'catalogItemId' in library ? library.catalogItemId : library.libraryId
        return (
          <LibraryRow
            key={id}
            hover
            data-testid={`${'catalogItemId' in library ? 'LibraryDashboard' : 'Library'}Row-${id}`}
          >
            {columns.map(column => (
              <TableCell key={column} data-testid={`Cell-${column}`}>
                {renderCell(column, library)}
              </TableCell>
            ))}
          </LibraryRow>
        )
      })}
    </>
  )
}
LibraryRows.displayName = 'LibraryRows'

const LibraryName = styled(Box, {
  shouldForwardProp: prop => prop !== '$tree' && prop !== '$level',
})<{ $tree: boolean; $level: number }>(({ theme, $tree, $level }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(0.5),
  paddingLeft: theme.spacing($tree ? $level * 3.5 + 3 : 0),
}))

const LibraryActions = styled(Box)({ marginLeft: 'auto', flexShrink: 0 })
const LibraryBwcStatus = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(1),
  width: 'min-content',
}))
const LibraryRow = styled(TableRow)({ '&:focus-within .hoverable': { visibility: 'visible' } })
