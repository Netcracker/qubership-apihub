import type { SseFrame } from '@portal/utils/sse'
import { parsePackageEvent, PublicationEventTracker } from './packageEvents'

function frame(event: string, data: unknown): SseFrame {
  return { event: event, data: JSON.stringify(data) }
}

describe('parsePackageEvent', () => {
  it('parses new-version and new-revision publication events', () => {
    expect(parsePackageEvent('pkg-1', frame('new-version', {
      version: '1.0',
      revision: 1,
      status: 'draft',
    }))).toEqual({
      id: 'pkg-1:new-version:1.0@1',
      type: 'new-version',
      version: '1.0',
      revision: 1,
      status: 'draft',
    })

    expect(parsePackageEvent('pkg-1', frame('new-revision', {
      version: '1.0',
      revision: 4,
      status: 'release',
    }))).toEqual({
      id: 'pkg-1:new-revision:1.0@4',
      type: 'new-revision',
      version: '1.0',
      revision: 4,
      status: 'release',
    })
  })

  it.each([
    ['unknown', { version: '1.0', revision: 1, status: 'draft' }],
    ['new-version', { version: '1.0', revision: 2, status: 'draft' }],
    ['new-version', { version: '1.0', revision: 1, status: 'unknown' }],
    ['new-revision', { version: '', revision: 4, status: 'release' }],
    ['new-revision', { version: '1.0', revision: 0, status: 'release' }],
    ['new-revision', { version: '1.0', revision: 1.5, status: 'release' }],
  ])('rejects invalid %s event %#', (event, data) => {
    expect(parsePackageEvent('pkg-1', frame(event, data))).toBeNull()
  })

  it('rejects malformed JSON data', () => {
    expect(parsePackageEvent('pkg-1', { event: 'new-version', data: '{broken' })).toBeNull()
  })
})

describe('PublicationEventTracker', () => {
  it('deduplicates event IDs', () => {
    const tracker = new PublicationEventTracker()
    const event = parsePackageEvent('pkg-1', frame('new-version', {
      version: '1.0',
      revision: 1,
      status: 'draft',
    }))!

    expect(tracker.has(event)).toBe(false)
    tracker.add(event)
    expect(tracker.has(event)).toBe(true)

    const freshTracker = new PublicationEventTracker()
    expect(freshTracker.has(event)).toBe(false)
  })
})
