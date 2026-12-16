import { type FC, Fragment, memo, useCallback, useMemo, useState } from 'react'
import { Box, IconButton, Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from '@mui/material'
import { type ColumnDef, flexRender, getCoreRowModel, useReactTable, type VisibilityState } from '@tanstack/react-table'
import KeyboardArrowDownOutlinedIcon from '@mui/icons-material/KeyboardArrowDownOutlined'
import KeyboardArrowRightOutlinedIcon from '@mui/icons-material/KeyboardArrowRightOutlined'
import { SubOpenApiTable } from './SubOpenApiTable'
import { COLUMNS_SIZES_MAP } from './operation-table'
import { TextWithOverflowTooltip } from '@netcracker/qubership-apihub-ui-shared/components/TextWithOverflowTooltip'
import { groupOperationsByTags } from '@portal/utils/operations'
import type { OperationData, OperationsData } from '@netcracker/qubership-apihub-ui-shared/entities/operations'
import { API_AUDIENCE_COLUMN_ID, API_KIND_COLUMN_ID, ENDPOINT_COLUMN_ID } from '@netcracker/qubership-apihub-ui-shared/entities/table-columns'
import { sortByProperty } from '@netcracker/qubership-apihub-ui-shared/utils/arrays'
import { isEmptyTag } from '@netcracker/qubership-apihub-ui-shared/utils/tags'

export type OpenApiTableTreeProps = {
  documentSlug: string
  operations: OperationsData
}

type OpenApiTreeTableData = {
  tag: string
  operations: ReadonlyArray<OperationData>
}

export const OpenApiTableTree: FC<OpenApiTableTreeProps> = memo(({ documentSlug, operations }) => {
  const [collapsedTags, setCollapsedTags] = useState<ReadonlySet<string>>(() => new Set())
  const toggleTag = useCallback((tag: string): void => {
    setCollapsedTags(previousTags => {
      const nextTags = new Set(previousTags)
      if (nextTags.has(tag)) {
        nextTags.delete(tag)
      } else {
        nextTags.add(tag)
      }
      return nextTags
    })
  }, [])

  const columns: ColumnDef<OpenApiTreeTableData>[] = useMemo(() => [
    {
      id: ENDPOINT_COLUMN_ID,
      header: 'Tag / Name / Path',
      cell: ({ row }) => (
        <Box sx={{ display: 'flex' }}>
          <IconButton sx={{ p: 0, mr: 1 }} onClick={() => toggleTag(row.id)}>
            {row.getIsExpanded()
              ? <KeyboardArrowDownOutlinedIcon sx={{ fontSize: '16px' }} />
              : <KeyboardArrowRightOutlinedIcon sx={{ fontSize: '16px' }} />}
          </IconButton>
          <TextWithOverflowTooltip tooltipText={row.original.tag}>
            {row.original.tag}
          </TextWithOverflowTooltip>
        </Box>
      ),
    },
    {
      id: API_AUDIENCE_COLUMN_ID,
      header: 'Audience',
    },
    {
      id: API_KIND_COLUMN_ID,
      header: 'Kind',
    },
  ], [toggleTag])

  const data: OpenApiTreeTableData[] = useMemo(() => {
    const operationsByTag = groupOperationsByTags(operations)
    // Keep distinct tags that compare equal in the browser locale in a consistent order.
    const tags = Object.keys(operationsByTag).sort()
    const tagGroups = sortByProperty(tags.map(tag => ({ tag: tag, operations: operationsByTag[tag] })), 'tag')

    return [
      ...tagGroups.filter(({ tag }) => isEmptyTag(tag)),
      ...tagGroups.filter(({ tag }) => !isEmptyTag(tag)),
    ]
  }, [operations])

  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({})
  const { getHeaderGroups, getRowModel } = useReactTable({
    data: data,
    columns: columns,
    state: { columnVisibility },
    getRowId: row => row.tag,
    getIsRowExpanded: row => !collapsedTags.has(row.id),
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
  })

  return (
    <TableContainer sx={{ mt: 1 }}>
      <Table>
        <TableHead>
          {getHeaderGroups().map(headerGroup => (
            <TableRow key={headerGroup.id}>
              {headerGroup.headers.map(header => (
                <TableCell
                  key={header.id}
                  align="left"
                  sx={{ width: COLUMNS_SIZES_MAP[header.id] ?? 'auto' }}
                >
                  {flexRender(header.column.columnDef.header, header.getContext())}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableHead>
        <TableBody>
          {getRowModel().rows.map((row) => (
            <Fragment key={row.id}>
              <TableRow>
                {row.getVisibleCells().map((cell) => (
                  <TableCell key={cell.id} data-testid="TagCell">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
              {row.getIsExpanded() && (
                <SubOpenApiTable documentSlug={documentSlug} operations={row.original.operations} />
              )}
            </Fragment>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  )
})
