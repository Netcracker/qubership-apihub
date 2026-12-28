import { Box, styled } from '@mui/material'

import type { Pixel } from '@netcracker/qubership-apihub-ui-shared/utils/types'

const STEP_FIELD_WIDTH: Pixel = 187

export const StepForm = styled('form')({
  display: 'flex',
  flexDirection: 'column',
  flex: 1,
  minHeight: 0,
})

export const StepToolbar = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(2),
  // A MUI button can shrink below its label, which would then stick out of the button
  '& > .MuiButton-root': { flexShrink: 0 },
}))

export const StepToolbarSearch = styled(Box)({
  marginLeft: 'auto',
})

export const StepToolbarFields = styled(Box)(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: `repeat(2, ${STEP_FIELD_WIDTH}px)`,
  gap: theme.spacing(1),
}))
