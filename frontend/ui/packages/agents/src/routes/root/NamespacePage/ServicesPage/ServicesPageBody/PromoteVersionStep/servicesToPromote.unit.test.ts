import {
  BREAKING_CHANGE_SEVERITY,
  type ChangesSummary,
} from '@netcracker/qubership-apihub-ui-shared/entities/change-severities'
import { EMPTY_CHANGE_SUMMARY } from '@netcracker/qubership-apihub-ui-shared/entities/version-changelog'
import {
  COMPLETE_PUBLISH_STATUS,
  ERROR_PUBLISH_STATUS,
  type PublishDetails,
  type PublishStatus,
  RUNNING_PUBLISH_STATUS,
} from '@netcracker/qubership-apihub-ui-shared/utils/packages-builder'

import type { ServiceConfig } from '@agents/entities/publish-config'
import type { Service } from '@agents/entities/services'
import type { SnapshotPublicationInfo } from '@agents/entities/snapshot-publication-info'
import { NO_PREVIOUS_VERSION_OPTION } from '@agents/entities/snapshots'
import type { SnapshotPublication } from '../../ServicesPageProvider/CreateSnapshotStateProvider'
import { BACKWARD_COMPATIBLE_BWC_STATUS, BACKWARD_INCOMPATIBLE_BWC_STATUS } from './bwcStatuses'
import { getServicesToPromote, getSnapshotsWithDetails } from './servicesToPromote'

const BASELINE_VERSION = '2025.4'

describe('servicesToPromote', () => {
  test('lists the published services with a baseline package of every ended snapshot, in the order of discovery', () => {
    const servicesToPromote = getServicesToPromote({
      services: [
        createService('service-a'),
        createService('service-b'),
        createService('service-n', false),
        createService('service-r'),
        createService('service-u'),
        createService('service-x'),
      ],
      snapshotPublications: [
        createSnapshotPublication(1, BASELINE_VERSION, ['service-b', 'service-x']),
        createSnapshotPublication(2, NO_PREVIOUS_VERSION_OPTION, ['service-a', 'service-n']),
        createSnapshotPublication(3, BASELINE_VERSION, ['service-r']),
      ],
      allPublishDetails: [
        createPublishDetails('service-b-publish', COMPLETE_PUBLISH_STATUS),
        createPublishDetails('service-x-publish', ERROR_PUBLISH_STATUS),
        createPublishDetails('snapshot-1-publish', COMPLETE_PUBLISH_STATUS),
        createPublishDetails('service-a-publish', COMPLETE_PUBLISH_STATUS),
        createPublishDetails('service-n-publish', COMPLETE_PUBLISH_STATUS),
        createPublishDetails('snapshot-2-publish', COMPLETE_PUBLISH_STATUS),
        createPublishDetails('service-r-publish', COMPLETE_PUBLISH_STATUS),
        createPublishDetails('snapshot-3-publish', RUNNING_PUBLISH_STATUS),
      ],
      snapshotPublicationInfos: new Map(),
    })

    expect(servicesToPromote.map(({ service, baselineVersion, snapshotPackageKey, snapshotVersionKey }) => ({
      serviceKey: service.key,
      baselineVersion: baselineVersion,
      snapshotPackageKey: snapshotPackageKey,
      snapshotVersionKey: snapshotVersionKey,
    }))).toEqual([
      {
        serviceKey: 'service-a',
        baselineVersion: '',
        snapshotPackageKey: 'service-a-package',
        snapshotVersionKey: 'snapshot-2',
      },
      {
        serviceKey: 'service-b',
        baselineVersion: BASELINE_VERSION,
        snapshotPackageKey: 'service-b-package',
        snapshotVersionKey: 'snapshot-1',
      },
    ])
  })

  test('takes the changes and the BWC status from the details of the snapshot', () => {
    const breakingChangeSummary = createChangeSummary(1)
    const servicesToPromote = getServicesToPromote(createCompleteSnapshotSource(
      BASELINE_VERSION,
      ['service-a', 'service-b', 'service-c'],
      { 'service-a': breakingChangeSummary, 'service-b': EMPTY_CHANGE_SUMMARY },
    ))

    expect(servicesToPromote.map(({ changeSummary, bwcStatus }) => ({ changeSummary, bwcStatus }))).toEqual([
      { changeSummary: breakingChangeSummary, bwcStatus: BACKWARD_INCOMPATIBLE_BWC_STATUS },
      { changeSummary: EMPTY_CHANGE_SUMMARY, bwcStatus: BACKWARD_COMPATIBLE_BWC_STATUS },
      { changeSummary: undefined, bwcStatus: undefined },
    ])
  })

  test('leaves the changes empty and takes the service as backward compatible for "No previous version"', () => {
    const [serviceToPromote] = getServicesToPromote(createCompleteSnapshotSource(
      NO_PREVIOUS_VERSION_OPTION,
      ['service-a'],
      { 'service-a': createChangeSummary(1) },
    ))

    expect(serviceToPromote.changeSummary).toBeUndefined()
    expect(serviceToPromote.bwcStatus).toBe(BACKWARD_COMPATIBLE_BWC_STATUS)
  })

  test('carries the errors of the publication of the service', () => {
    const servicesToPromote = getServicesToPromote({
      services: [createService('service-a'), createService('service-b')],
      snapshotPublications: [createSnapshotPublication(1, BASELINE_VERSION, ['service-a', 'service-b'])],
      allPublishDetails: [
        createPublishDetails('service-a-publish', COMPLETE_PUBLISH_STATUS, { hasErrors: true }),
        createPublishDetails('service-b-publish', COMPLETE_PUBLISH_STATUS, { changelogHasErrors: true }),
        createPublishDetails('snapshot-1-publish', COMPLETE_PUBLISH_STATUS),
      ],
      snapshotPublicationInfos: new Map(),
    })

    expect(servicesToPromote.map(({ snapshotHasErrors, snapshotChangelogHasErrors }) => ({
      snapshotHasErrors,
      snapshotChangelogHasErrors,
    }))).toEqual([
      { snapshotHasErrors: true, snapshotChangelogHasErrors: false },
      { snapshotHasErrors: false, snapshotChangelogHasErrors: true },
    ])
  })

  test('reads the details only of the published snapshots that ended with a published service', () => {
    const snapshotPublications = [
      createSnapshotPublication(1, BASELINE_VERSION, ['service-a', 'service-b']),
      createSnapshotPublication(2, BASELINE_VERSION, ['service-c']),
      createSnapshotPublication(3, BASELINE_VERSION, ['service-d']),
      createSnapshotPublication(4, BASELINE_VERSION, ['service-e']),
    ]

    expect(getSnapshotsWithDetails(snapshotPublications, [
      createPublishDetails('service-a-publish', COMPLETE_PUBLISH_STATUS),
      createPublishDetails('service-b-publish', ERROR_PUBLISH_STATUS),
      createPublishDetails('snapshot-1-publish', COMPLETE_PUBLISH_STATUS),
      createPublishDetails('service-c-publish', COMPLETE_PUBLISH_STATUS),
      createPublishDetails('snapshot-2-publish', RUNNING_PUBLISH_STATUS),
      createPublishDetails('service-d-publish', ERROR_PUBLISH_STATUS),
      createPublishDetails('snapshot-3-publish', COMPLETE_PUBLISH_STATUS),
      createPublishDetails('service-e-publish', COMPLETE_PUBLISH_STATUS),
      createPublishDetails('snapshot-4-publish', ERROR_PUBLISH_STATUS),
    ])).toEqual([snapshotPublications[0]])
  })
})

function createCompleteSnapshotSource(
  baseline: string,
  serviceKeys: ReadonlyArray<string>,
  changesByServiceKey: Readonly<Record<string, ChangesSummary>>,
): Parameters<typeof getServicesToPromote>[0] {
  return {
    services: serviceKeys.map(serviceKey => createService(serviceKey)),
    snapshotPublications: [createSnapshotPublication(1, baseline, serviceKeys)],
    allPublishDetails: [
      ...serviceKeys.map(serviceKey => createPublishDetails(`${serviceKey}-publish`, COMPLETE_PUBLISH_STATUS)),
      createPublishDetails('snapshot-1-publish', COMPLETE_PUBLISH_STATUS),
    ],
    snapshotPublicationInfos: new Map([['snapshot-1', createSnapshotPublicationInfo(changesByServiceKey)]]),
  }
}

function createService(key: string, hasBaseline = true): Service {
  return {
    key: key,
    specs: [],
    baseline: hasBaseline
      ? { packageKey: `${key}-baseline`, name: key, versions: [], url: '', releaseVersionPattern: '.*' }
      : undefined,
  }
}

function createSnapshotPublication(
  snapshotNumber: number,
  baseline: string,
  serviceKeys: ReadonlyArray<string>,
): SnapshotPublication {
  return {
    name: `snapshot-${snapshotNumber}`,
    baseline: baseline,
    config: {
      snapshotConfig: { publishId: `snapshot-${snapshotNumber}-publish`, packageId: 'workspace-snapshots' },
      serviceConfigs: serviceKeys.map(createServiceConfig),
      builderId: 'builder',
    },
  }
}

function createServiceConfig(serviceKey: string): ServiceConfig {
  return {
    serviceId: serviceKey,
    publishId: `${serviceKey}-publish`,
    packageId: `${serviceKey}-package`,
    version: '',
    previousVersion: '',
    versionFolder: '',
    labels: [],
    status: 'draft',
    refs: [],
    files: [],
    operations: [],
  }
}

function createPublishDetails(
  publishId: string,
  status: PublishStatus,
  flags?: Pick<PublishDetails, 'hasErrors' | 'changelogHasErrors'>,
): PublishDetails {
  return { publishId: publishId, status: status, ...flags }
}

function createSnapshotPublicationInfo(
  changesByServiceKey: Readonly<Record<string, ChangesSummary>>,
): SnapshotPublicationInfo {
  return {
    services: Object.entries(changesByServiceKey).map(([serviceKey, changeSummary]) => ({
      key: serviceKey,
      packageKey: `${serviceKey}-package`,
      changeSummary: changeSummary,
      baselineFound: true,
      baselineVersionFound: true,
      hasErrors: false,
      changelogHasErrors: false,
    })),
  }
}

function createChangeSummary(breakingCount: number): ChangesSummary {
  return { ...EMPTY_CHANGE_SUMMARY, [BREAKING_CHANGE_SEVERITY]: breakingCount }
}
