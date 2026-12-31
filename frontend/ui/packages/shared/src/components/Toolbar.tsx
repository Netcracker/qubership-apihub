import { type FC, type ReactNode, memo } from 'react'
import Box from '@mui/material/Box'
import Card from '@mui/material/Card'
import CardHeader from '@mui/material/CardHeader'
import { styled } from '@mui/material/styles'

import type { TestableProps } from './Testable'

export type ToolbarProps = {
  breadcrumbs?: ReactNode
  header?: ReactNode
  action?: ReactNode
  size?: ToolbarSize
  maxWidthHeaderToolbar?: number
  fullWidthHeader?: boolean
} & TestableProps

export const Toolbar: FC<ToolbarProps> = memo<ToolbarProps>(({
  breadcrumbs,
  header,
  action,
  size = SMALL_TOOLBAR_SIZE,
  maxWidthHeaderToolbar,
  fullWidthHeader = false,
  'data-testid': dataTestId,
}) => {
  return (
    <Card>
      <ToolbarCardHeader
        sx={{
          height: TOOLBAR_HEIGHT[breadcrumbs ? LARGE_TOOLBAR_SIZE : size],
          px: 4,
          maxWidth: maxWidthHeaderToolbar,
        }}
        title={breadcrumbs}
        subheader={
          <ToolbarHeaderContent fullWidthHeader={fullWidthHeader}>{header}</ToolbarHeaderContent>
        }
        subheaderTypographyProps={{ variant: 'h5', color: '#000000' }}
        action={
          <Box display="flex" gap={1}>
            {action}
          </Box>
        }
        data-testid={dataTestId}
      />
    </Card>
  )
})

export const SMALL_TOOLBAR_SIZE = 'small'
export const MEDIUM_TOOLBAR_SIZE = 'medium'
export const LARGE_TOOLBAR_SIZE = 'large'
type ToolbarSize =
  | typeof SMALL_TOOLBAR_SIZE
  | typeof MEDIUM_TOOLBAR_SIZE
  | typeof LARGE_TOOLBAR_SIZE

const TOOLBAR_HEIGHT: Record<ToolbarSize, string> = {
  [SMALL_TOOLBAR_SIZE]: '36px',
  [MEDIUM_TOOLBAR_SIZE]: '64px',
  [LARGE_TOOLBAR_SIZE]: '72px',
}

const ToolbarCardHeader = styled(CardHeader)({
  // clip clips like hidden without focus scrolling; minWidth: 0 preserves hidden's shrink behavior.
  '& .MuiCardHeader-content': { overflow: 'clip', minWidth: 0 },
})

const ToolbarHeaderContent = styled(Box, {
  shouldForwardProp: prop => prop !== 'fullWidthHeader',
})<{ fullWidthHeader: boolean }>(({ theme, fullWidthHeader }) => ({
  display: 'flex',
  maxWidth: fullWidthHeader ? '100%' : '55vw',
  gap: theme.spacing(1),
  alignItems: fullWidthHeader ? 'center' : 'baseline',
  height: fullWidthHeader ? 32 : 28,
}))
