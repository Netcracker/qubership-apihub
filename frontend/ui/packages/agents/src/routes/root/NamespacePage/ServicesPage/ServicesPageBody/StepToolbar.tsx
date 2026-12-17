import { Box, Button, styled } from '@mui/material'
import type { FC } from 'react'

import type { Pixel } from '@netcracker/qubership-apihub-ui-shared/utils/types'

export const STEP_FIELD_WIDTH: Pixel = 187

export const StepToolbar = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(2),
  // A MUI button can shrink below its label, which would then stick out of the button
  '& > .MuiButton-root': { flexShrink: 0 },
}))

export const StepToolbarFields = styled(Box)(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: `repeat(2, ${STEP_FIELD_WIDTH}px)`,
  gap: theme.spacing(1),
}))

type StepToolbarResetButtonProps = {
  disabled: boolean
  onClick: () => void
}

export const StepToolbarResetButton: FC<StepToolbarResetButtonProps> = ({ disabled, onClick }) => (
  <Button data-testid="ResetButton" variant="outlined" disabled={disabled} onClick={onClick}>
    Reset
  </Button>
)

StepToolbarResetButton.displayName = 'StepToolbarResetButton'
