export type NotificationSeverity = 'success' | 'error' | 'info' | 'warning'

export type NotificationLink = {
  href: string
  name: string
}

export type NotificationButton = {
  title: string
  onClick: () => void
}

export type NotificationTemplateLink = {
  path: string
  displayName: string
}

// One notification in the global stack.
// A simple notification renders `message` (optionally with an external `link` and an action `button`).
// A template notification renders `messageTemplate` with `{link}` placeholders resolved against `links`
// (publication notifications).
export type QueuedNotification = {
  id: string
  severity: NotificationSeverity
  // Persistent notifications are closed only through the X button or a template link navigation.
  persistent?: boolean
  title: string
  message?: string
  link?: NotificationLink
  button?: NotificationButton
  messageTemplate?: string
  links?: NotificationTemplateLink[]
}

export type NotificationStackState = {
  visible: QueuedNotification[]
  queued: QueuedNotification[]
}

export const MAX_VISIBLE_NOTIFICATIONS = 3

export function enqueueNotification(state: NotificationStackState, notification: QueuedNotification): NotificationStackState {
  if (containsNotification(state, notification.id)) {
    return state
  }

  const queued = [...state.queued, notification]
  const promoted = takeNextNotifications(queued, freeVisibleSlots(state.visible))
  return {
    visible: [...promoted.reverse(), ...state.visible],
    queued: queued,
  }
}

export function dismissNotification(state: NotificationStackState, notificationId: string): NotificationStackState {
  const visible = state.visible.filter(({ id }) => id !== notificationId)
  const queued = state.queued.filter(({ id }) => id !== notificationId)
  const promoted = takeNextNotifications(queued, freeVisibleSlots(visible))
  return {
    visible: [...promoted.reverse(), ...visible],
    queued: queued,
  }
}

function containsNotification({ visible, queued }: NotificationStackState, notificationId: string): boolean {
  return [...visible, ...queued].some(({ id }) => id === notificationId)
}

function freeVisibleSlots(visible: QueuedNotification[]): number {
  return Math.max(MAX_VISIBLE_NOTIFICATIONS - visible.length, 0)
}

function takeNextNotifications(queued: QueuedNotification[], count: number): QueuedNotification[] {
  return count > 0 ? queued.splice(0, count) : []
}
