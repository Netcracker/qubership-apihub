import { type FC, memo, type ReactElement } from 'react'
import { Box, IconButton, Link, Slide, Snackbar, SnackbarContent, Typography } from '@mui/material'
import { snackbarContentClasses } from '@mui/material/SnackbarContent'
import { styled } from '@mui/material/styles'
import { typographyClasses } from '@mui/material/Typography'
import ErrorOutlinedIcon from '@mui/icons-material/ErrorOutlined'
import InfoIcon from '@mui/icons-material/Info'
import CloseOutlinedIcon from '@mui/icons-material/CloseOutlined'
import { DEFAULT_TEXT_COLOR } from '../../themes/colors'
import {
  ERROR_NOTIFICATION_TYPE,
  INFO_NOTIFICATION_TYPE,
  SUCCESS_NOTIFICATION_TYPE,
  WARNING_NOTIFICATION_TYPE,
} from '../../utils/notifications'
import { CheckCircleIcon } from '../../icons/CheckCircleIcon'
import { WarningFilledIcon } from '../../icons/WarningFilledIcon'

export type NotificationData = {
  title: string
  /** A notification without a message shows its title alone. */
  message?: string
  type: NotificationType
  link?: LinkType
}

export type LinkType = {
  name: string
  href: string
}

export type NotificationType =
  | typeof SUCCESS_NOTIFICATION_TYPE
  | typeof ERROR_NOTIFICATION_TYPE
  | typeof INFO_NOTIFICATION_TYPE
  | typeof WARNING_NOTIFICATION_TYPE

export type NotificationProps = NotificationData & Readonly<{
  open: boolean
  setOpen: (value: boolean) => void
}>

const NOTIFICATION_TYPE_ICON_MAP: Record<NotificationType, ReactElement> = {
  [SUCCESS_NOTIFICATION_TYPE]: <CheckCircleIcon color="secondary" fontSize="small" data-testid="SuccessIcon"/>,
  [ERROR_NOTIFICATION_TYPE]: <ErrorOutlinedIcon color="error" fontSize="small" data-testid="ErrorIcon"/>,
  [INFO_NOTIFICATION_TYPE]: <InfoIcon color="primary" fontSize="small"/>,
  [WARNING_NOTIFICATION_TYPE]: <WarningFilledIcon color="warning" fontSize="small"/>,
}

export const Notification: FC<NotificationProps> = memo<NotificationProps>((props) => {
  const {
    open,
    setOpen,
    title,
    message,
    link,
    type,
  } = props

  if (!open) {
    return null
  }

  return (
    <Snackbar
      open={open}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      TransitionComponent={(props) => <Slide {...props} direction="up"/>}
      onClose={() => setOpen(false)}
      data-testid="Snackbar"
    >
      <NotificationContent
        message={
          <Box sx={{ display: 'flex' }}>
            {NOTIFICATION_TYPE_ICON_MAP[type]}
            <NotificationText>
              <Typography variant="subtitle1">{title}</Typography>
              {message && <Typography variant="body2" sx={{ wordBreak: 'break-word' }}>{message}</Typography>}
              {link && <Link variant="subtitle2" href={link.href}>{link.name}</Link>}
            </NotificationText>

            <NotificationCloseButton size="small" onClick={() => setOpen(false)}>
              <CloseOutlinedIcon fontSize="small"/>
            </NotificationCloseButton>
          </Box>
        }
      />
    </Snackbar>
  )
})

// Takes the spacing of a notification of the design library and overrides the fixed size of the shared theme,
// which the snackbar of the Portal uses.
const NotificationContent = styled(SnackbarContent)(({ theme }) => ({
  width: 'auto',
  maxWidth: 400,
  minHeight: 0,
  padding: theme.spacing(1, 1.5),
  // A 20 px line of text with 2 px above and below it is as high as the close button
  [`& .${snackbarContentClasses.message}`]: {
    padding: theme.spacing(0.25, 0),
  },
}))

const NotificationText = styled(Box)(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing(0.5),
  marginLeft: theme.spacing(0.75),
  // The close button sits over this padding
  paddingRight: theme.spacing(3),
  overflow: 'hidden',
  [`& .${typographyClasses.root}`]: {
    lineHeight: '20px',
  },
}))

const NotificationCloseButton = styled(IconButton)(({ theme }) => ({
  position: 'absolute',
  top: theme.spacing(1),
  right: theme.spacing(1.5),
  color: DEFAULT_TEXT_COLOR,
}))
