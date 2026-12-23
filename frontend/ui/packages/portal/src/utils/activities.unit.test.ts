import type { Activity } from '../entities/activities'
import { EventType } from '../entities/activity-enums'
import { getActivityMessageServiceInstance } from './activities'

test('formats the version label field without changing label values or status text', () => {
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
      versionMeta: ['status from \'draft\' to \'release\'', 'versionLabels from [] to [versionLabels sample]'],
    },
  }

  expect(getActivityMessageServiceInstance(activity).mapActivityToMessage().messageTemplate)
    .toBe('Changed status from \'draft\' to \'release\', version labels from [] to [versionLabels sample] for {link} version of Test Package package')
})
