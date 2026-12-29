import type { FC, ReactNode } from 'react'
import { memo } from 'react'
import Box from '@mui/material/Box'
import Card from '@mui/material/Card'
import CardHeader from '@mui/material/CardHeader'
import type { TestableProps } from './Testable'

export type ToolbarProps = {
  breadcrumbs?: ReactNode
  header?: ReactNode
  action?: ReactNode
  size?: ToolbarSize
  /** The height of the header row, 28px by default; a row of form fields needs more. */
  headerHeight?: number
  maxWidthHeaderToolbar?: number
} & TestableProps

export const Toolbar: FC<ToolbarProps> = memo<ToolbarProps>(({
  breadcrumbs,
  header,
  action,
  size = SMALL_TOOLBAR_SIZE,
  headerHeight = DEFAULT_HEADER_HEIGHT,
  maxWidthHeaderToolbar,
  'data-testid': dataTestId,
}) => {
  const toolbarSize = breadcrumbs ? LARGE_TOOLBAR_SIZE : size

  return (
    <Card>
      <CardHeader
        sx={{
          ...(toolbarSize === LARGE_TOOLBAR_SIZE ? PAGE_TOOLBAR_STYLE : PANEL_TOOLBAR_STYLE),
          height: TOOLBAR_HEIGHT[toolbarSize],
          maxWidth: maxWidthHeaderToolbar,
        }}
        title={breadcrumbs}
        subheader={
          <Box
            display="flex"
            maxWidth="55vw"
            gap={1}
            alignItems="baseline"
            height={headerHeight}
          >
            {header}
          </Box>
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

const DEFAULT_HEADER_HEIGHT = 28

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

// A page toolbar lines up with the icons of the left menu
const PAGE_TOOLBAR_STYLE = {
  px: 2,
  // MUI moves the action 8px into the side padding
  '& .MuiCardHeader-action': { mr: 0 },
}

// A toolbar inside a panel lines up with the content of the panel
const PANEL_TOOLBAR_STYLE = {
  px: 4,
}
