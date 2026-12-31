import type { Activity, PatchVersionMetaActivityDetails } from '@portal/entities/activities'
import { EventType } from '@portal/entities/activity-enums'
import { getActivityMessageServiceInstance, LINK_PLACEHOLDER } from '@portal/utils/activities'

// User-entered values contain link placeholders to verify that formatting preserves them as literal text.
const name = `Name ${LINK_PLACEHOLDER} ${LINK_PLACEHOLDER}`
const version = `${name}@1`

const baseActivity = {
  date: '2026-12-03T06:43:21Z',
  principal: { type: 'user', id: 'user' },
  userId: 'user',
  packageId: 'workspace.package',
  packageName: name,
  kind: 'package',
} as const

const roleDetails = { memberId: 'member', memberName: name, roles: [{ roleId: 'custom', role: name }] }
const groupDetails = { version: version, groupName: name, apiType: 'rest' } as const

describe('package activity messages', () => {
  // Each formatter preserves user-entered placeholders while keeping generated placeholders aligned with links.
  test.each<Activity>([
    { ...baseActivity, activityType: EventType.GRANT_ROLE_EVENT, details: roleDetails },
    { ...baseActivity, activityType: EventType.DELETE_ROLE_EVENT, details: roleDetails },
    { ...baseActivity, activityType: EventType.UPDATE_ROLE_EVENT, details: roleDetails },
    {
      ...baseActivity,
      activityType: EventType.PUBLISH_NEW_VERSION_EVENT,
      details: { version: version, status: 'draft' },
    },
    { ...baseActivity, activityType: EventType.DELETE_VERSION_EVENT, details: { version: version, status: 'draft' } },
    {
      ...baseActivity,
      activityType: EventType.PUBLISH_NEW_REVISION_EVENT,
      details: { version: version, status: 'draft' },
    },
    { ...baseActivity, activityType: EventType.DELETE_REVISION_EVENT, details: { version: version, status: 'draft' } },
    {
      ...baseActivity,
      activityType: EventType.PATCH_VERSION_META_EVENT,
      details: { version: version, versionMeta: [`versionLabels from [] to [${name}]`] },
    },
    { ...baseActivity, activityType: EventType.CREATE_MANUAL_GROUP_EVENT, details: groupDetails },
    { ...baseActivity, activityType: EventType.DELETE_MANUAL_GROUP_EVENT, details: groupDetails },
    {
      ...baseActivity,
      activityType: EventType.UPDATE_OPERATIONS_GROUP_PARAMETERS_EVENT,
      details: { ...groupDetails, groupParameters: ['name'], isPrefixGroup: false },
    },
    {
      ...baseActivity,
      activityType: EventType.UPDATE_DOCUMENT_SHAREABILITY_EVENT,
      details: { version: version, documentDisplayName: name, shareabilityStatus: 'shareable' },
    },
  ])('preserves literal link placeholders in user text for $activityType', activity => {
    const message = getActivityMessageServiceInstance(activity).mapActivityToMessage()
    expect(message.messageTemplate).not.toBe('')
    expect(message.messageTemplate.split(LINK_PLACEHOLDER).length - 1).toBe(message.links?.length ?? 0)
    expect(message.messageTemplate.replaceAll('\u2060', '')).toContain(name)
  })

  test('formats the version label field without changing label values or status text', () => {
    expect(getVersionMetaMessageTemplate(['status from \'draft\' to \'release\'', 'versionLabels from [] to [versionLabels sample]']))
      .toBe('Changed status from \'draft\' to \'release\', version labels from [] to [versionLabels sample] for {link} version of Test Package package')
  })

  test('formats the version label field when the stored event has no old or new values', () => {
    expect(getVersionMetaMessageTemplate(['versionLabels']))
      .toBe('Changed version labels for {link} version of Test Package package')
  })
})

function getVersionMetaMessageTemplate(versionMeta: PatchVersionMetaActivityDetails['versionMeta']): string {
  const activity: Activity = {
    activityType: EventType.PATCH_VERSION_META_EVENT,
    date: '2026-12-21T09:19:31Z',
    principal: { type: 'user', id: 'tester' },
    userId: 'tester',
    packageId: 'TEST.PKG',
    packageName: 'Test Package',
    kind: 'package',
    details: {
      version: '1.0@1',
      versionMeta: versionMeta,
    },
  }

  return getActivityMessageServiceInstance(activity).mapActivityToMessage().messageTemplate
}
