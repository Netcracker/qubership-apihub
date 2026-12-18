import type { QueuedNotification, NotificationStackState } from './notificationsQueue'
import { dismissNotification, enqueueNotification } from './notificationsQueue'

function notification(id: string): QueuedNotification {
  return {
    id: id,
    severity: 'info',
    title: `Notification ${id}`,
    message: `Message ${id}`,
  }
}

function persistentNotification(id: string): QueuedNotification {
  return { ...notification(id), persistent: true }
}

function state(ids: string[]): NotificationStackState {
  return { visible: ids.map(notification), queued: [] }
}

describe('notifications queue', () => {
  it('shows up to three newest notifications and queues the rest', () => {
    let result = state(['3', '2', '1'])
    result = enqueueNotification(result, notification('4'))

    expect(result.visible.map(({ id }) => id)).toEqual(['3', '2', '1'])
    expect(result.queued.map(({ id }) => id)).toEqual(['4'])
  })

  it('promotes the next queued notification when a visible one is dismissed', () => {
    let result = state(['3', '2', '1'])
    result = enqueueNotification(result, notification('4'))
    result = dismissNotification(result, '2')

    expect(result.visible.map(({ id }) => id)).toEqual(['4', '3', '1'])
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

  it('dismisses only the notification with the requested ID', () => {
    const result = dismissNotification(state(['3', '2', '1']), '3')

    expect(result.visible.map(({ id }) => id)).toEqual(['2', '1'])
    expect(result.queued).toEqual([])
  })

  it('stacks persistent notifications the same way as simple ones', () => {
    let result = enqueueNotification(state(['3', '2']), persistentNotification('pub-1'))

    expect(result.visible.map(({ id }) => id)).toEqual(['pub-1', '3', '2'])

    result = enqueueNotification(result, notification('simple-1'))

    expect(result.visible.map(({ id }) => id)).toEqual(['pub-1', '3', '2'])
    expect(result.queued.map(({ id }) => id)).toEqual(['simple-1'])
  })
})
