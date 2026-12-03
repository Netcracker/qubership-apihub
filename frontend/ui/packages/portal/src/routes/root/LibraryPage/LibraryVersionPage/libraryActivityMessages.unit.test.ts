import type { LibraryActivityItemDto } from '@portal/entities/libraryActivities'
import { EMPTY_ACTIVITY_MESSAGE, LINK_PLACEHOLDER } from '@portal/utils/activities'

import { getLibraryActivityMessage, isKnownLibraryActivity } from './libraryActivityMessages'

const baseActivity = {
  date: '2026-12-03T06:43:21Z',
  principal: { type: 'user', id: 'user' },
  libraryId: 'w.databind',
  libraryName: 'Jackson databind',
} as const

const memberParams = { memberId: 'member', memberName: 'Reader', roles: [{ roleId: 'read', role: 'Viewer' }] }

describe('library activity messages', () => {
  it.each<LibraryActivityItemDto>([
    { ...baseActivity, eventType: 'create_library' },
    { ...baseActivity, eventType: 'delete_library' },
    { ...baseActivity, eventType: 'patch_library_meta', params: { libraryMeta: ['name from \'Old\' to \'New\''] } },
    { ...baseActivity, eventType: 'import_version', params: { version: '2.18.2', status: 'release' } },
    {
      ...baseActivity,
      eventType: 'import_version',
      params: { version: '2.18.2', status: 'release', previousVersion: '2.13.5' },
    },
    {
      ...baseActivity,
      eventType: 'patch_version_meta',
      params: { version: '2.18.2', versionMeta: ['status from \'draft\' to \'release\''] },
    },
    { ...baseActivity, eventType: 'delete_version', params: { version: '2.18.2', status: 'release' } },
    { ...baseActivity, eventType: 'grant_role', params: memberParams },
    { ...baseActivity, eventType: 'update_role', params: memberParams },
    { ...baseActivity, eventType: 'delete_role', params: memberParams },
  ])('maps $eventType to text with matching links', activity => {
    const message = getLibraryActivityMessage(activity)
    expect(message.messageTemplate).not.toBe('')
    expect(message.messageTemplate.split(LINK_PLACEHOLDER).length - 1).toBe(message.links?.length ?? 0)
    if (activity.eventType === 'import_version') {
      expect(message).toEqual({
        messageTemplate: `Published version {link} (release)${
          activity.params.previousVersion ? ', compared with 2.13.5' : ''
        }`,
        links: [{
          path: '/portal/libraries/w.databind/versions/2.18.2/overview/summary',
          displayName: '2.18.2',
        }],
      })
    }
  })

  it('links the library and the version', () => {
    const libraryLink = { path: '/portal/libraries/w.databind', displayName: 'Jackson databind' }
    expect(getLibraryActivityMessage({ ...baseActivity, eventType: 'create_library' }).links).toEqual([libraryLink])
    expect(
      getLibraryActivityMessage({
        ...baseActivity,
        eventType: 'patch_library_meta',
        params: { libraryMeta: ['name from \'Old\' to \'New\''] },
      }).links,
    ).toEqual([libraryLink])
    expect(
      getLibraryActivityMessage({
        ...baseActivity,
        eventType: 'patch_version_meta',
        params: { version: '2.18.2', versionMeta: ['labels'] },
      }).links,
    ).toEqual([{ path: '/portal/libraries/w.databind/versions/2.18.2/overview/summary', displayName: '2.18.2' }])
  })

  it('keeps a link placeholder in user text as text', () => {
    const message = getLibraryActivityMessage({
      ...baseActivity,
      eventType: 'patch_library_meta',
      params: { libraryMeta: [`name from 'Old' to 'New ${LINK_PLACEHOLDER}'`] },
    })
    expect(message.messageTemplate.split(LINK_PLACEHOLDER)).toHaveLength(2)
    expect(message.messageTemplate.replace('\u2060', '')).toContain(`'New ${LINK_PLACEHOLDER}'`)
  })

  it('returns an empty message for an unknown event', () => {
    const activity = { ...baseActivity, eventType: 'unknown' } as unknown as LibraryActivityItemDto
    expect(isKnownLibraryActivity(activity)).toBe(false)
    expect(getLibraryActivityMessage(activity)).toEqual(EMPTY_ACTIVITY_MESSAGE)
  })
})
