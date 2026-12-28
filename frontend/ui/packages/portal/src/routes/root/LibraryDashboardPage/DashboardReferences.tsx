import {
  Alert,
  Box,
  IconButton,
  Link,
  styled,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
} from '@mui/material'
import { type FC, Fragment } from 'react'
import { Link as RouterLink, useOutletContext } from 'react-router'

import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { CONTENT_PLACEHOLDER_AREA, Placeholder } from '@netcracker/qubership-apihub-ui-shared/components/Placeholder'
import { useDocumentTitle } from '@netcracker/qubership-apihub-ui-shared/hooks/common/useDocumentTitle'
import { DashboardIcon } from '@netcracker/qubership-apihub-ui-shared/icons/DashboardIcon'
import { DeleteIcon } from '@netcracker/qubership-apihub-ui-shared/icons/DeleteIcon'
import { LayersIcon } from '@netcracker/qubership-apihub-ui-shared/icons/LayersIcon'

import type { DashboardReferenceTree, DashboardVersionDto } from '@portal/entities/libraryDashboards'

import { getCatalogError } from '../catalog/catalogErrors'
import { getLibraryVersionPath } from '../LibraryPage/LibraryVersionPage/libraryVersion'
import { useDashboard } from './api/useDashboard'
import { useDashboardContent } from './api/useDashboardContent'
import { getDashboardPath } from './dashboardPaths'

export const DashboardReferences: FC = () => {
  const { dashboardId, version } = useOutletContext<DashboardVersionDto>()
  const { data: dashboard } = useDashboard(dashboardId)
  useDocumentTitle(['References', version, dashboard?.name ?? dashboardId])
  const { data, error, isInitialLoading } = useDashboardContent(dashboardId, version, 'references')
  if (isInitialLoading) {
    return <LoadingIndicator />
  }
  if (error) {
    return <Alert severity="error">{getCatalogError(error)}</Alert>
  }

  return <DashboardReferenceList nodes={data?.references ?? []} />
}
DashboardReferences.displayName = 'DashboardReferences'

type ReferenceListProps = {
  nodes: readonly DashboardReferenceTree[]
  onRemove?: (item: DashboardReferenceTree) => void
}

export const DashboardReferenceList: FC<ReferenceListProps> = ({ nodes, onRemove }) => {
  if (!nodes.length) {
    return <Placeholder invisible={false} area={CONTENT_PLACEHOLDER_AREA} message="No references." />
  }
  return (
    <TableContainer>
      <Table stickyHeader>
        <TableHead>
          <TableRow>
            <TableCell>Library or Dashboard ID</TableCell>
            <TableCell>Version</TableCell>
            {onRemove && <TableCell align="right">Actions</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          <ReferenceRows nodes={nodes} depth={0} onRemove={onRemove} />
        </TableBody>
      </Table>
    </TableContainer>
  )
}
DashboardReferenceList.displayName = 'DashboardReferenceList'

const ReferenceRows: FC<ReferenceListProps & { depth: number }> = ({ nodes, depth, onRemove }) => (
  <>
    {nodes.map(node => {
      const id = node.libraryId ?? node.dashboardId
      const to = node.dashboardId !== undefined
        ? getDashboardPath(node.dashboardId, node.version)
        : getLibraryVersionPath(node.libraryId, node.version)
      return (
        <Fragment key={JSON.stringify([id, node.version])}>
          <TableRow hover>
            <TableCell>
              <ReferenceName $depth={depth}>
                {node.dashboardId ? <DashboardIcon /> : <LayersIcon />}
                <Link component={RouterLink} to={to}>{id}</Link>
              </ReferenceName>
            </TableCell>
            <TableCell>{node.version}</TableCell>
            {onRemove && (
              <TableCell align="right">
                {depth === 0 && (
                  <Tooltip title="Remove">
                    <IconButton
                      size="small"
                      aria-label={`Remove ${id}`}
                      onClick={() => onRemove(node)}
                    >
                      <DeleteIcon />
                    </IconButton>
                  </Tooltip>
                )}
              </TableCell>
            )}
          </TableRow>
          {!!node.references?.length && <ReferenceRows nodes={node.references} depth={depth + 1} onRemove={onRemove} />}
        </Fragment>
      )
    })}
  </>
)
ReferenceRows.displayName = 'ReferenceRows'
const ReferenceName = styled(Box, { shouldForwardProp: prop => prop !== '$depth' })<{ $depth: number }>((
  { theme, $depth },
) => ({ display: 'flex', alignItems: 'center', gap: theme.spacing(1), paddingLeft: theme.spacing($depth * 3) }))
