import { Alert, Button } from '@mui/material'
import { type FC, memo } from 'react'

type LibraryErrorAlertProps = Readonly<{ message: string; onRetry?: () => void; retryDisabled?: boolean }>

export const LibraryErrorAlert: FC<LibraryErrorAlertProps> = memo(({ message, onRetry, retryDisabled }) => (
  <Alert
    severity="error"
    action={onRetry && (
      <Button color="inherit" size="small" disabled={retryDisabled} onClick={onRetry}>Retry</Button>
    )}
  >
    {message}
  </Alert>
))
LibraryErrorAlert.displayName = 'LibraryErrorAlert'
