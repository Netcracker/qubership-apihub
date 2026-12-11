import { styled, Table, TableCell } from '@mui/material'

/** A table where some columns keep the width of their content. The body cells are `AutoLayoutTableCell`. */
export const AutoLayoutTable = styled(Table)({
  tableLayout: 'auto',
})

/**
 * With `fitContent`, the column is never narrower than the content, which stays on one line. Without it, the column
 * can get narrower, and the content has to cut its own text.
 */
export const AutoLayoutTableCell = styled(TableCell, {
  shouldForwardProp: prop => prop !== 'fitContent',
})<{ fitContent: boolean }>(({ fitContent }) => (
  fitContent ? { whiteSpace: 'nowrap' } : { maxWidth: 0 }
))
