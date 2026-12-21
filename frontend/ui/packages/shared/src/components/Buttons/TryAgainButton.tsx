import { Button } from '@mui/material'
import type { FC } from 'react'

import type { TestableProps } from '../Testable'

type TryAgainButtonProps = {
  disabled?: boolean
  onClick: () => void
} & TestableProps

export const TryAgainButton: FC<TryAgainButtonProps> = ({
  disabled,
  onClick,
  'data-testid': dataTestId,
}) => (
  <Button variant="contained" disabled={disabled} onClick={onClick} data-testid={dataTestId}>
    Try Again
  </Button>
)

TryAgainButton.displayName = 'TryAgainButton'
