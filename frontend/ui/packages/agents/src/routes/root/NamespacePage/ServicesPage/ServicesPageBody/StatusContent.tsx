import { Box } from '@mui/material'
import { styled } from '@mui/material/styles'
import type { FC, ReactNode } from 'react'

import { TextWithOverflowTooltip } from '@netcracker/qubership-apihub-ui-shared/components/TextWithOverflowTooltip'

type StatusContentProps = {
  marker: ReactNode
  text: string
}

export const StatusContent: FC<StatusContentProps> = ({ marker, text }) => (
  <StatusContentRoot>
    {marker}
    <TextWithOverflowTooltip variant="inherit" tooltipText={text}>{text}</TextWithOverflowTooltip>
  </StatusContentRoot>
)

StatusContent.displayName = 'StatusContent'

const StatusContentRoot = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(1),
}))
