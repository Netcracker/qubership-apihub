import type { FC, ReactElement } from 'react'
import * as React from 'react'
import { memo, useCallback, useRef, useState } from 'react'
import { useEvent } from 'react-use'
import type { NotificationDetail } from '../../EventBusProvider'
import {
  SHOW_ERROR_NOTIFICATION,
  SHOW_INFO_NOTIFICATION,
  SHOW_NOTIFICATION,
  SHOW_SUCCESS_NOTIFICATION,
  SHOW_WARNING_NOTIFICATION,
  useEventBus,
} from '../../EventBusProvider'
import { Box, Button, IconButton, Link, Paper, Typography } from '@mui/material'
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined'
import CloseOutlinedIcon from '@mui/icons-material/CloseOutlined'
import ErrorOutlinedIcon from '@mui/icons-material/ErrorOutlined'
import InfoIcon from '@mui/icons-material/Info'
import { YellowWarningIcon } from '@netcracker/qubership-apihub-ui-shared/icons/WarningIcon'
import { ActivityMessageContent } from '@portal/components/ActivityMessageContent'
import type { QueuedNotification } from './notificationsQueue'
import { dismissNotification, enqueueNotification } from './notificationsQueue'

// The global notification stack: success/error/info/warning notifications and publication notifications
// share one queue (max 3 visible, the newest on top), so they can never overlap each other.
export const Notification: FC = memo(() => {
  const [state, setState] = useState({ visible: [] as QueuedNotification[], queued: [] as QueuedNotification[] })
  const idRef = useRef(0)
  const nextId = useCallback((): string => `notification-${++idRef.current}`, [])

  const push = useCallback((notification: Omit<QueuedNotification, 'id'> & { id?: string }) => {
    const { id, ...rest } = notification
    setState(current => enqueueNotification(current, { ...rest, id: id ?? nextId() }))
  }, [nextId])

  const dismiss = useCallback((notificationId: string) => {
    setState(current => dismissNotification(current, notificationId))
  }, [])

  useEvent(SHOW_SUCCESS_NOTIFICATION, ({ detail: { title = 'Success', message, link, button } }: CustomEvent<NotificationDetail>) => {
    push({ severity: SUCCESS_NOTIFICATION_TYPE, title: title, message: message, link: link, button: button })
  })

  useEvent(SHOW_ERROR_NOTIFICATION, ({ detail: { title = 'Error', message = 'Something went wrong', link, button } }: CustomEvent<NotificationDetail>) => {
    push({ severity: ERROR_NOTIFICATION_TYPE, title: title, message: message, link: link, button: button })
  })

  useEvent(SHOW_INFO_NOTIFICATION, ({ detail: { title = '', message, link, button } }: CustomEvent<NotificationDetail>) => {
    push({ severity: INFO_NOTIFICATION_TYPE, title: title, message: message, link: link, button: button })
  })

  useEvent(SHOW_WARNING_NOTIFICATION, ({ detail: { title = '', message, link, button } }: CustomEvent<NotificationDetail>) => {
    push({ severity: WARNING_NOTIFICATION_TYPE, title: title, message: message, link: link, button: button })
  })

  useEvent(SHOW_NOTIFICATION, ({ detail }: CustomEvent<QueuedNotification>) => {
    push(detail)
  })

  // The deck has one view (GF-011 mockup): only the front (newest) notification is fully rendered,
  // the rest stay behind it as deck chins and surface one by one when the front one is dismissed.
  // One chin per notification behind the front one, at most two.
  const [frontNotification] = state.visible
  const chinCount = Math.min(Math.max(state.visible.length - 1, 0), MAX_STACK_CHINS)

  return (
    <Box
      data-testid="Snackbar"
      role="status"
      aria-live="polite"
      sx={{
        position: 'fixed',
        bottom: 24,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: (theme) => theme.zIndex.snackbar,
        width: NOTIFICATION_STACK_WIDTH,
        // Room for the chins peeking under the front card, so the deck keeps the same bottom offset.
        pb: `${chinCount * STACK_CHIN_PEEK}px`,
      }}
    >
      <Box sx={{ position: 'relative' }}>
        {Array.from({ length: chinCount }, (_, index) => (
          <Paper
            key={index}
            elevation={6}
            aria-hidden
            sx={{
              position: 'absolute',
              left: (index + 1) * STACK_CHIN_INSET,
              right: (index + 1) * STACK_CHIN_INSET,
              bottom: -(index + 1) * STACK_CHIN_PEEK,
              height: STACK_CHIN_HEIGHT,
              borderRadius: '0 0 8px 8px',
              bgcolor: 'background.paper',
              opacity: 1 - (index + 1) * 0.2,
              zIndex: MAX_STACK_CHINS - index,
            }}
          />
        ))}
        {frontNotification &&
          <NotificationItem key={frontNotification.id} notification={frontNotification} onDismiss={dismiss}/>}
      </Box>
    </Box>
  )
})

const NOTIFICATION_STACK_WIDTH = 360
const MAX_STACK_CHINS = 2
const STACK_CHIN_HEIGHT = 16
const STACK_CHIN_INSET = 8
const STACK_CHIN_PEEK = 8

type NotificationItemProps = {
  notification: QueuedNotification
  onDismiss: (notificationId: string) => void
}

const NotificationItem: FC<NotificationItemProps> = memo(({ notification, onDismiss }) => {
  const { id, severity, title, message, link, button, messageTemplate, links, onLinkClick } = notification
  const isPublication = messageTemplate !== undefined

  return (
    <Paper
      elevation={6}
      data-testid={isPublication ? 'PublicationNotification' : 'SimpleNotification'}
      // Error notifications are announced immediately; everything else goes through the polite live region
      // of the stack container.
      role={severity === ERROR_NOTIFICATION_TYPE ? 'alert' : undefined}
      sx={{ width: '100%', position: 'relative', zIndex: MAX_STACK_CHINS + 1, bgcolor: 'background.paper', borderRadius: '8px' }}
    >
      <Box sx={{ display: 'flex', p: 2, pr: 5 }}>
        {SEVERITY_ICON_MAP[severity]}
        <Box sx={{ display: 'flex', flexDirection: 'column', ml: 1, overflow: 'hidden' }}>
          {title &&
            <Typography variant="subtitle1">
              {title}
            </Typography>
          }
          {message &&
            <Typography variant="body2" sx={{ wordBreak: 'break-word', whiteSpace: 'pre-wrap' }}>
              {message}
            </Typography>
          }
          {messageTemplate &&
            <Typography variant="body2" sx={{ wordBreak: 'break-word', whiteSpace: 'pre-wrap' }}>
              <ActivityMessageContent
                message={{ messageTemplate: messageTemplate, links: links }}
                onLinkClick={() => {
                  onLinkClick?.()
                  onDismiss(id)
                }}
              />
            </Typography>
          }
          {link && <Link variant="subtitle2" href={link.href}>{link.name}</Link>}
          {button &&
            <Button
              sx={{ p: 0, mr: 'auto', minWidth: 0, display: 'inline-block' }}
              onClick={() => {
                button.onClick()
                onDismiss(id)
              }}
            >
              {button.title}
            </Button>
          }
        </Box>
      </Box>
      <IconButton
        sx={{ position: 'absolute', right: 8, top: 8, color: '#353C4E' }}
        onClick={() => onDismiss(id)}
        data-testid={isPublication ? 'ClosePublicationNotification' : 'CloseOutlinedIcon'}
      >
        <CloseOutlinedIcon fontSize="small"/>
      </IconButton>
    </Paper>
  )
})

const SUCCESS_NOTIFICATION_TYPE = 'success'
const ERROR_NOTIFICATION_TYPE = 'error'
const INFO_NOTIFICATION_TYPE = 'info'
const WARNING_NOTIFICATION_TYPE = 'warning'

export type NotificationType =
  | typeof SUCCESS_NOTIFICATION_TYPE
  | typeof ERROR_NOTIFICATION_TYPE
  | typeof INFO_NOTIFICATION_TYPE
  | typeof WARNING_NOTIFICATION_TYPE

export function useShowSuccessNotification(): (detail: NotificationDetail) => void {
  const { showSuccessNotification } = useEventBus()
  return (detail: NotificationDetail) => showSuccessNotification(detail)
}

export function useShowErrorNotification(): (detail: NotificationDetail) => void {
  const { showErrorNotification } = useEventBus()
  return (detail: NotificationDetail) => showErrorNotification(detail)
}

export function useShowInfoNotification(): (detail: NotificationDetail) => void {
  const { showInfoNotification } = useEventBus()
  return (detail: NotificationDetail) => showInfoNotification(detail)
}

export function useShowWarningNotification(): (detail: NotificationDetail) => void {
  const { showWarningNotification } = useEventBus()
  return (detail: NotificationDetail) => showWarningNotification(detail)
}

export function useShowNotification(): (detail: QueuedNotification) => void {
  const { showNotification } = useEventBus()
  return (detail: QueuedNotification) => showNotification(detail)
}

const SEVERITY_ICON_MAP: Record<NotificationType, ReactElement> = {
  [SUCCESS_NOTIFICATION_TYPE]: <CheckCircleOutlinedIcon color="secondary" data-testid="SuccessIcon"/>,
  [ERROR_NOTIFICATION_TYPE]: <ErrorOutlinedIcon color="error" data-testid="ErrorIcon"/>,
  [INFO_NOTIFICATION_TYPE]: <InfoIcon color="primary" data-testid="InfoIcon"/>,
  [WARNING_NOTIFICATION_TYPE]: <YellowWarningIcon/>,
}
