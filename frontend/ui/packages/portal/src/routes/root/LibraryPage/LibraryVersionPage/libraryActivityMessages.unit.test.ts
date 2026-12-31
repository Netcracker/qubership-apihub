import type { LibraryActivityItemDto } from '@portal/entities/libraryActivities'
import { type ActivityMessage, EMPTY_ACTIVITY_MESSAGE, LINK_PLACEHOLDER } from '@portal/utils/activities'

import { getLibraryActivityMessage, isKnownLibraryActivity } from './libraryActivityMessages'

const baseActivity = {
  date: '2026-12-03T06:43:21Z',
  principal: { type: 'user', id: 'user' },
  catalogItemId: 'w.databind',
  kind: 'library',
  catalogItemName: 'Jackson databind',
} as const

const memberParams = { memberId: 'member', memberName: 'Reader', roles: [{ roleId: 'read', role: 'Viewer' }] }
const libraryLink = { path: '/portal/libraries/w.databind', displayName: 'Jackson databind' }
const versionLink = { path: '/portal/libraries/w.databind/versions/2.18.2/overview/summary', displayName: '2.18.2' }

describe('library activity messages', () => {
  // Known events produce exact activity text and link targets, including comparison and role-change details.
  test.each<[string, LibraryActivityItemDto, ActivityMessage]>([
    [
      'create library event',
      { ...baseActivity, eventType: 'create_library' },
      { messageTemplate: 'Created library {link}', links: [libraryLink] },
    ],
    [
      'delete library event',
      { ...baseActivity, eventType: 'delete_library' },
      { messageTemplate: 'Deleted library Jackson databind' },
    ],
    [
      'library metadata update',
      { ...baseActivity, eventType: 'patch_library_meta', params: { libraryMeta: ['name from \'Old\' to \'New\''] } },
      { messageTemplate: 'Changed library {link}: name from \'Old\' to \'New\'', links: [libraryLink] },
    ],
    [
      'version import',
      { ...baseActivity, eventType: 'import_version', params: { version: '2.18.2', status: 'release' } },
      { messageTemplate: 'Published version {link} (release)', links: [versionLink] },
    ],
    [
      'version import with a comparison',
      {
        ...baseActivity,
        eventType: 'import_version',
        params: { version: '2.18.2', status: 'release', previousVersion: '2.13.5' },
      },
      { messageTemplate: 'Published version {link} (release), compared with 2.13.5', links: [versionLink] },
    ],
    [
      'version metadata update',
      {
        ...baseActivity,
        eventType: 'patch_version_meta',
        params: { version: '2.18.2', versionMeta: ['status from \'draft\' to \'release\''] },
      },
      { messageTemplate: 'Changed version {link}: status from \'draft\' to \'release\'', links: [versionLink] },
    ],
    [
      'version deletion',
      { ...baseActivity, eventType: 'delete_version', params: { version: '2.18.2', status: 'release' } },
      { messageTemplate: 'Deleted version 2.18.2 (release)' },
    ],
    [
      'role grant',
      { ...baseActivity, eventType: 'grant_role', params: memberParams },
      { messageTemplate: 'Granted Viewer to Reader' },
    ],
    [
      'role addition',
      {
        ...baseActivity,
        eventType: 'update_role',
        params: { memberId: 'member', memberName: 'Reader', roleId: 'editor', role: 'Editor', action: 'add' },
      },
      { messageTemplate: 'Granted Editor to Reader' },
    ],
    [
      'role removal',
      {
        ...baseActivity,
        eventType: 'update_role',
        params: { memberId: 'member', memberName: 'Reader', roleId: 'editor', role: 'Editor', action: 'remove' },
      },
      { messageTemplate: 'Removed Editor from Reader' },
    ],
    [
      'role replacement',
      { ...baseActivity, eventType: 'update_role', params: memberParams },
      { messageTemplate: 'Changed the roles of Reader to Viewer' },
    ],
    [
      'role deletion',
      { ...baseActivity, eventType: 'delete_role', params: memberParams },
      { messageTemplate: 'Removed Viewer from Reader' },
    ],
  ])('formats %s with the expected text and links', (_case, activity, expected) => {
    expect(getLibraryActivityMessage(activity)).toEqual(expected)
  })

  // User-entered placeholders remain literal text; only generated placeholders correspond to activity links.
  test('keeps a link placeholder in user text as text', () => {
    const message = getLibraryActivityMessage({
      ...baseActivity,
      eventType: 'patch_library_meta',
      params: { libraryMeta: [`name from 'Old' to 'New ${LINK_PLACEHOLDER}'`] },
    })
    expect(message.messageTemplate.split(LINK_PLACEHOLDER)).toHaveLength(2)
    expect(message.messageTemplate.replace('\u2060', '')).toContain(`'New ${LINK_PLACEHOLDER}'`)
  })

  // Dashboard role events share names with library events but must never produce library messages.
  test.each(
    [
      { ...baseActivity, eventType: 'unknown' },
      { ...baseActivity, kind: 'dashboard', eventType: 'grant_role', params: memberParams },
    ] as const,
  )('ignores $kind event $eventType', activity => {
    expect(isKnownLibraryActivity(activity)).toBe(false)
    expect(getLibraryActivityMessage(activity)).toEqual(EMPTY_ACTIVITY_MESSAGE)
  })
})
