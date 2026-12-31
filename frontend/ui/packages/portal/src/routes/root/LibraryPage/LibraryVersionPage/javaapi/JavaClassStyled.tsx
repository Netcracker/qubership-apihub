import { Box, styled } from '@mui/material'

// The top padding sits outside the scrolling box, as in the operation preview, so it stays while the class scrolls
export const ViewerBox = styled(Box)(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  height: '100%',
  paddingTop: theme.spacing(1),
}))

export const ViewerScrollBox = styled(Box)(({ theme }) => ({
  flex: 1,
  minHeight: 0,
  overflow: 'auto',
  padding: theme.spacing(0, 2, 1),
}))

// The package rows put py 4px around the title (ExpandableItem); the API Changes table already uses ExpandableItem
export const RowTitleBox = styled(Box)(({ theme }) => ({
  padding: theme.spacing(0.5, 0),
  width: '100%',
  minWidth: 0,
}))
