import { EMPTY_ACTIVITY_MESSAGE } from '@portal/utils/activities'

import { getDashboardActivityMessage } from './dashboardActivityMessages'

beforeEach(() => jest.clearAllMocks())

const base = {
  catalogItemId: 'w.d',
  catalogItemName: 'D{link}',
  date: '2026-01-01',
  principal: { id: 'u', type: 'user' },
  kind: 'dashboard',
} as const
const member = { memberName: 'A{link}', memberId: 'a', roles: [{ role: 'Viewer', roleId: 'viewer' }] }

// Only the renderer can insert link slots, even when names contain a placeholder.
test.each(
  [
    ['create_dashboard', undefined, 'Created Library Dashboard {link}'],
    ['delete_dashboard', undefined, 'Deleted Library Dashboard D{\u2060link}'],
    ['patch_dashboard_meta', { dashboardMeta: ['name'] }, 'Changed Library Dashboard {link}: name'],
    ['grant_role', member, 'Granted Viewer to A{\u2060link}'],
    ['delete_role', member, 'Removed Viewer from A{\u2060link}'],
    ['update_role', { ...member, action: 'add', role: 'Editor' }, 'Granted Editor to A{\u2060link}'],
    ['delete_version', { version: 'v@2', status: 'draft' }, 'Deleted revision v@2 (draft)'],
  ] as const,
)('formats %s', (eventType, params, expected) => {
  expect(getDashboardActivityMessage({ ...base, eventType: eventType, params: params }).messageTemplate).toBe(expected)
})

// Dashboard updates omit versionMeta and use exact pins.
test.each(['publish_dashboard', 'patch_version_meta'])('links %s to the dashboard revision', eventType => {
  const message = getDashboardActivityMessage({
    ...base,
    eventType: eventType,
    params: { version: 'v+1@2', status: 'release' },
  })
  expect(message.links?.[0].path).toBe('/portal/library-dashboards/w.d/versions/v%2B1%402/overview')
})

// Previous version text cannot add a second renderer link slot.
test('escapes a link placeholder in the previous version of a publication', () => {
  const message = getDashboardActivityMessage({
    ...base,
    eventType: 'publish_dashboard',
    params: { version: 'v@2', status: 'draft', previousVersion: 'v{link}@1' },
  })
  expect(message.messageTemplate).toBe('Published revision {link} (draft), compared with v{\u2060link}@1')
  expect(message.links).toHaveLength(1)
})

// A shared role event is meaningful only in its own catalog.
test('skips library events', () => {
  expect(
    getDashboardActivityMessage({ ...base, kind: 'library', eventType: 'grant_role', params: member }).messageTemplate,
  ).toBe('')
})

test.each([
  { eventType: 'unknown_dashboard_event' },
  { eventType: 'publish_dashboard' },
  { eventType: 'update_role' },
  { eventType: 'patch_dashboard_meta', params: { dashboardMeta: 'name' } },
])('skips unknown or incomplete activity %j', activity => {
  expect(getDashboardActivityMessage({ ...base, ...activity })).toEqual(EMPTY_ACTIVITY_MESSAGE)
})

test.each(
  [
    ['publish_dashboard', 'Published revision {link}'],
    ['patch_version_meta', 'Changed revision {link}'],
    ['delete_version', 'Deleted revision v@2'],
  ] as const,
)('escapes the status text in %s', (eventType, prefix) => {
  expect(getDashboardActivityMessage({ ...base, eventType: eventType, params: { version: 'v@2', status: '{link}' } }))
    .toMatchObject({ messageTemplate: `${prefix} ({\u2060link})` })
})
