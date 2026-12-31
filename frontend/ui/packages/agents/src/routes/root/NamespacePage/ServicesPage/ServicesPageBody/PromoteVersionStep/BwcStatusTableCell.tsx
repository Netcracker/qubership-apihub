import type { Row } from '@tanstack/react-table'
import { type FC, memo } from 'react'

import { StatusContent } from '../StatusContent'
import { BWC_STATUS_MESSAGES, type BwcStatus } from './bwcStatuses'
import { BWC_STATUS_ICONS } from './bwcStatusIcons'

type BwcStatusTableCellProps = {
  value: Row<CellData>
}

type CellData = Partial<{
  bwcStatus: BwcStatus
}>

export const BwcStatusTableCell: FC<BwcStatusTableCellProps> = memo<BwcStatusTableCellProps>(({
  value: { original: { bwcStatus } },
}) => {
  if (!bwcStatus) {
    return null
  }

  return <StatusContent marker={BWC_STATUS_ICONS[bwcStatus]} text={BWC_STATUS_MESSAGES[bwcStatus]} />
})

BwcStatusTableCell.displayName = 'BwcStatusTableCell'
