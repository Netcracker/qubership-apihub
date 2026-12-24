import type { Row } from '@tanstack/react-table'
import { flexRender } from '@tanstack/react-table'
import type { FC } from 'react'
import { memo } from 'react'
import { useSnapshotPublicationInfo } from '../useSnapshotPublicationInfo'
import { Skeleton, TableCell, TableRow, Typography } from '@mui/material'
import type { SnapshotsTableData } from './SnapshotsTable'
import { AutoLayoutTableCell } from '@netcracker/qubership-apihub-ui-shared/components/AutoLayoutTable'
import { isEmpty } from '@netcracker/qubership-apihub-ui-shared/utils/arrays'

export type SnapshotsSubTableProps = {
  value: Row<SnapshotsTableData>
  lastColumnId: string
  fitContentColumnIds: ReadonlySet<string>
}

export const SnapshotsSubTable: FC<SnapshotsSubTableProps> = memo<SnapshotsSubTableProps>(({
  value: {
    id,
    original,
    getVisibleCells,
  }, lastColumnId, fitContentColumnIds,
}) => {
  const { snapshotPublicationInfo, isLoading: isSnapshotPublicationInfoLoading } = useSnapshotPublicationInfo({
    snapshotKey: original.snapshot!.versionKey,
  })

  if (isSnapshotPublicationInfoLoading) {
    return (
      <TableRow key={id}>
        {getVisibleCells().map(({ column: { id } }) => (
          <TableCell key={id}>
            <Skeleton variant="text"/>
          </TableCell>
        ))}
      </TableRow>
    )
  }

  if (isEmpty(snapshotPublicationInfo.services)) {
    return (
      <TableRow key={id}>
        <TableCell colSpan={getVisibleCells().length}>
          <Typography noWrap variant="inherit" color="grey.500" pl={5}>No services</Typography>
        </TableCell>
      </TableRow>
    )
  }

  return (
    <>
      {snapshotPublicationInfo.services.map(service => (
        <TableRow key={`${id}-${service.key}`}>
          {getVisibleCells().map(({ column: { id, columnDef }, getContext }) => (
            <AutoLayoutTableCell
              data-testid={`Cell-${id}`}
              key={id}
              align={id === lastColumnId ? 'right' : 'left'}
              fitContent={fitContentColumnIds.has(id)}
            >
              {flexRender(columnDef.cell, {
                ...getContext(),
                row: {
                  ...getContext().row,
                  original: {
                    servicePublishInfo: service,
                    changeSummary: service.changeSummary,
                    bwcErrors: service.viewChangesUrl ? service.changeSummary?.breaking : undefined,
                    viewChangesUrl: service.viewChangesUrl,
                  },
                },
              })}
            </AutoLayoutTableCell>
          ))}
        </TableRow>
      ))}
    </>
  )
})
