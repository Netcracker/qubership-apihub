import { Box, styled } from '@mui/material'

const STEP_FIELD_WIDTH = 187

// As in the design: the main button stands 16 px after the fields, and the search box of the step takes the right end
// of the row
export const StepToolbar = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(2),
}))

export const StepToolbarFields = styled(Box)(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: `repeat(2, ${STEP_FIELD_WIDTH}px)`,
  gap: theme.spacing(1),
}))
