import Box from '@mui/material/Box'
import { styled } from '@mui/material/styles'
import type { SvgIconProps } from '@mui/material/SvgIcon'
import Tooltip from '@mui/material/Tooltip'
import { type FC, memo } from 'react'

import { WarningFilledIcon } from '../icons/WarningFilledIcon'
import { WarningOutlinedIcon } from '../icons/WarningOutlinedIcon'
import type { TestableProps } from './Testable'

type WarningIndicatorProps = TestableProps & {
  tooltip?: string
  disabled?: boolean
  fontSize?: SvgIconProps['fontSize']
}

export const WarningIndicator: FC<WarningIndicatorProps> = memo<WarningIndicatorProps>(({
  tooltip,
  disabled = false,
  fontSize = 'small',
  'data-testid': dataTestId,
}) => (
  // The tooltip sets its text as the aria-label of the box, and the role makes a screen reader read it
  <Tooltip title={tooltip}>
    <IndicatorRoot role={tooltip ? 'img' : undefined} data-testid={dataTestId}>
      {disabled
        ? <WarningOutlinedIcon color="disabled" fontSize={fontSize} />
        : <WarningFilledIcon color="warning" fontSize={fontSize} />}
    </IndicatorRoot>
  </Tooltip>
))

WarningIndicator.displayName = 'WarningIndicator'

const IndicatorRoot = styled(Box)({
  display: 'flex',
  flexShrink: 0,
})
