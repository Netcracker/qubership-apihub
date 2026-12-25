import type { NotificationType } from './Notification'
import type { ButtonType, LinkType } from '../../EventBusProvider'
import type { ActivityMessageLink } from '@portal/utils/activityMessages'

// One notification in the global stack.
// A simple notification renders `message` (optionally with an external `link` and an action `button`).
// A template notification renders `messageTemplate` with `{link}` placeholders resolved against `links`
// (publication notifications).
export type QueuedNotification = {
  id: string
  severity: NotificationType
  title: string
  message?: string
  link?: LinkType
  button?: ButtonType
  messageTemplate?: string
  links?: ActivityMessageLink[]
  // Runs when a link of a template notification is clicked, before the notification is dismissed
  // (publication notifications invalidate the target version content there).
  onLinkClick?: () => void
}

export type NotificationStackState = {
  visible: QueuedNotification[]
  queued: QueuedNotification[]
}

export const MAX_VISIBLE_NOTIFICATIONS = 3

// Order is purely chronological, severity never affects it (GF-011, Flow 1):
// a new toast appears on top at once and pushes the others down; when three are already visible,
// the oldest visible toast is hidden but stays in the stack. `queued` holds hidden toasts,
// newest first (they were hidden in the order newer arrivals pushed them out).
export function enqueueNotification(state: NotificationStackState, notification: QueuedNotification): NotificationStackState {
  if (containsNotification(state, notification.id)) {
    return state
  }

  const visible = [notification, ...state.visible]
  return {
    visible: visible.slice(0, MAX_VISIBLE_NOTIFICATIONS),
    queued: [...visible.slice(MAX_VISIBLE_NOTIFICATIONS), ...state.queued],
  }
}

// Dismissing removes only the requested toast; the remaining ones keep their order, and the newest
// hidden toast reappears at the bottom of the visible stack.
export function dismissNotification(state: NotificationStackState, notificationId: string): NotificationStackState {
  const visible = state.visible.filter(({ id }) => id !== notificationId)
  const queued = state.queued.filter(({ id }) => id !== notificationId)
  const freeSlots = Math.max(MAX_VISIBLE_NOTIFICATIONS - visible.length, 0)
  return {
    visible: [...visible, ...queued.slice(0, freeSlots)],
    queued: queued.slice(freeSlots),
  }
}

function containsNotification({ visible, queued }: NotificationStackState, notificationId: string): boolean {
  return [...visible, ...queued].some(({ id }) => id === notificationId)
}
