import type { QueuedNotification, NotificationStackState } from './notificationsQueue'
import { dismissNotification, enqueueNotification } from './notificationsQueue'

function notification(id: string, severity: QueuedNotification['severity'] = 'info'): QueuedNotification {
  return {
    id: id,
    severity: severity,
    title: `Notification ${id}`,
    message: `Message ${id}`,
  }
}

function state(visibleIds: string[], queuedIds: string[] = []): NotificationStackState {
  return { visible: visibleIds.map(id => notification(id)), queued: queuedIds.map(id => notification(id)) }
}

function ids(notifications: QueuedNotification[]): string[] {
  return notifications.map(({ id }) => id)
}

describe('notifications queue', () => {
  it('puts a new notification on top and pushes the others down', () => {
    const result = enqueueNotification(state(['3', '2']), notification('4'))

    expect(ids(result.visible)).toEqual(['4', '3', '2'])
    expect(result.queued).toEqual([])
  })

  it('shows a new notification at once, hiding the oldest visible one even at full stack', () => {
    const result = enqueueNotification(state(['3', '2', '1']), notification('4'))

    expect(ids(result.visible)).toEqual(['4', '3', '2'])
    expect(ids(result.queued)).toEqual(['1'])
  })

  it('orders by arrival time, not by severity', () => {
    let result = enqueueNotification(state(['3', '2', '1']), notification('4', 'error'))
    result = enqueueNotification(result, notification('5', 'success'))

    expect(ids(result.visible)).toEqual(['5', '4', '3'])
    expect(ids(result.queued)).toEqual(['2', '1'])
  })

  it('brings the newest hidden notification back at the bottom when a visible one is dismissed', () => {
    let result = enqueueNotification(state(['3', '2', '1']), notification('4'))
    result = dismissNotification(result, '4')

    expect(ids(result.visible)).toEqual(['3', '2', '1'])
    expect(result.queued).toEqual([])
  })

  it('matches the GF-011 example: 4 error, 5 success, dismiss 4 leaves 5, 3, 2 with 1 hidden', () => {
    let result = enqueueNotification(state(['3', '2', '1']), notification('4', 'error'))
    result = enqueueNotification(result, notification('5', 'success'))
    result = dismissNotification(result, '4')

    expect(ids(result.visible)).toEqual(['5', '3', '2'])
    expect(ids(result.queued)).toEqual(['1'])
  })

  it('dismisses a hidden notification without changing the visible order', () => {
    let result = enqueueNotification(state(['3', '2', '1']), notification('4'))
    result = dismissNotification(result, '1')

    expect(ids(result.visible)).toEqual(['4', '3', '2'])
    expect(result.queued).toEqual([])
  })

  it('suppresses duplicate notifications in visible and queued lists', () => {
    let result = state(['3', '2', '1'])
    result = enqueueNotification(result, notification('4'))
    const before = result

    result = enqueueNotification(result, notification('2'))
    result = enqueueNotification(result, notification('4'))

    expect(result).toEqual(before)
  })

  it('keeps hidden notifications in hiding order across several dismissals', () => {
    let result = state(['3', '2', '1'])
    result = enqueueNotification(result, notification('4'))
    result = enqueueNotification(result, notification('5'))

    result = dismissNotification(result, '5')
    expect(ids(result.visible)).toEqual(['4', '3', '2'])
    expect(ids(result.queued)).toEqual(['1'])

    result = dismissNotification(result, '4')
    expect(ids(result.visible)).toEqual(['3', '2', '1'])
    expect(result.queued).toEqual([])
  })
})
