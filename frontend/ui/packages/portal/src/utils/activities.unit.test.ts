import type { Activity, PatchVersionMetaActivityDetails } from '../entities/activities'
import { EventType } from '../entities/activity-enums'
import { getActivityMessageServiceInstance } from './activities'

test('formats the version label field without changing label values or status text', () => {
  expect(getMessageTemplate(['status from \'draft\' to \'release\'', 'versionLabels from [] to [versionLabels sample]']))
    .toBe('Changed status from \'draft\' to \'release\', version labels from [] to [versionLabels sample] for {link} version of Test Package package')
})

test('formats the version label field when the stored event has no old or new values', () => {
  expect(getMessageTemplate(['versionLabels']))
    .toBe('Changed version labels for {link} version of Test Package package')
})

function getMessageTemplate(versionMeta: PatchVersionMetaActivityDetails['versionMeta']): string {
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
