import { Box, styled } from '@mui/material'

import type { Pixel } from '@netcracker/qubership-apihub-ui-shared/utils/types'

const STEP_FIELD_WIDTH: Pixel = 187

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

// The form holds only the fields, and the submit button names it in its `form` attribute. Search and the checkboxes of
// the table stand outside it, so Enter in them does not submit it
export const StepToolbarFields = styled('form')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: `repeat(2, ${STEP_FIELD_WIDTH}px)`,
  gap: theme.spacing(1),
}))
