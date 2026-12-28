import { Box, styled, Typography } from '@mui/material'
import type { Row } from '@tanstack/react-table'
import { type FC, memo } from 'react'

import { OverflowTooltip } from '@netcracker/qubership-apihub-ui-shared/components/OverflowTooltip'
import { WarningIndicator } from '@netcracker/qubership-apihub-ui-shared/components/WarningIndicator'
import { isEmpty } from '@netcracker/qubership-apihub-ui-shared/utils/arrays'

import type { Service } from '@agents/entities/services'

export type BaselinePackageTableCellProps = {
  value: Row<CellData>
  noBaselinePackageTooltip?: string
}

type CellData = Partial<{
  service: Service
}>

export const BaselinePackageTableCell: FC<BaselinePackageTableCellProps> = memo<BaselinePackageTableCellProps>((
  { value: { original: { service } }, noBaselinePackageTooltip },
) => {
  if (!service) {
    return null
  }

  // A service without API documents is drawn grey, as its name is
  const disabled = isEmpty(service.specs)
  const color = disabled ? 'action.disabled' : 'inherit'

  if (!service.baseline) {
    return (
      <NoBaselinePackage>
        <WarningIndicator
          tooltip={noBaselinePackageTooltip}
          disabled={disabled}
          data-testid="NoBaselinePackageWarning"
        />
        <Typography noWrap variant="inherit" color={color}>No baseline package</Typography>
      </NoBaselinePackage>
    )
  }

  const baselinePackage = `${service.baseline.packageKey} / ${service.baseline.name}`
  return (
    <Box display="flex">
      <OverflowTooltip title={baselinePackage}>
        <Typography noWrap variant="inherit" color={color}>{baselinePackage}</Typography>
      </OverflowTooltip>
    </Box>
  )
})

const NoBaselinePackage = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(0.5),
}))
