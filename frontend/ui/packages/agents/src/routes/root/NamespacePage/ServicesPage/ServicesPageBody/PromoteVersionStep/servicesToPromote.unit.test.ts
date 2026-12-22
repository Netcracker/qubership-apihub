import {
  BREAKING_CHANGE_SEVERITY,
  type ChangesSummary,
} from '@netcracker/qubership-apihub-ui-shared/entities/change-severities'
import { EMPTY_CHANGE_SUMMARY } from '@netcracker/qubership-apihub-ui-shared/entities/version-changelog'
import {
  DRAFT_VERSION_STATUS,
  RELEASE_VERSION_STATUS,
  VERSION_STATUSES,
  type VersionStatuses,
} from '@netcracker/qubership-apihub-ui-shared/entities/version-status'
import {
  COMPLETE_PUBLISH_STATUS,
  ERROR_PUBLISH_STATUS,
  type PublishDetails,
  type PublishStatus,
  RUNNING_PUBLISH_STATUS,
} from '@netcracker/qubership-apihub-ui-shared/utils/packages-builder'
import { VERSION_RESTRICTED_SYMBOLS_ERROR } from '@netcracker/qubership-apihub-ui-shared/utils/validations'

import type { ServiceConfig } from '@agents/entities/publish-config'
import type { Service } from '@agents/entities/services'
import type { SnapshotPublicationInfo } from '@agents/entities/snapshot-publication-info'
import { NO_PREVIOUS_VERSION_OPTION } from '@agents/entities/snapshots'
import type {
  PromotedVersion,
  SnapshotPublication,
} from '../../ServicesPageProvider/ServicesPublicationOptionsProvider'
import { ERROR_STEP_STATUS } from '../../ServicesPageProvider/servicesSteps'
import {
  BACKWARD_COMPATIBLE_BWC_STATUS,
  BACKWARD_INCOMPATIBLE_BWC_STATUS,
  getPromoteVersionStepStatus,
  getPromotionVersionError,
  getPublicationFailedServiceKeys,
  getServiceKeysByBaselineVersion,
  getServicesOutsidePromotedVersions,
  getServicesToPromote,
  getSnapshotsWithDetails,
  isPartlyPublished,
  PROMOTION_VERSION_EQUALS_BASELINE_ERROR,
  type ServiceToPromote,
  splitByVersionPattern,
  toPromotedVersion,
} from './servicesToPromote'

const BASELINE_VERSION = '2025.4'
const NO_PUBLICATION_FAILED_SERVICE_KEYS: ReadonlySet<string> = new Set()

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

  test('refuses a version with a character that is not allowed', () => {
    expect(getPromotionVersionError('2026??45', [], [])).toBe(VERSION_RESTRICTED_SYMBOLS_ERROR)
  })

  test('refuses the baseline version of a selected service and accepts that of a service not selected', () => {
    const servicesToPromote = [
      createServiceToPromote('service-a', { baselineVersion: BASELINE_VERSION }),
      createServiceToPromote('service-b', { baselineVersion: '2025.3' }),
    ]

    expect(getPromotionVersionError(BASELINE_VERSION, servicesToPromote, ['service-a']))
      .toBe(PROMOTION_VERSION_EQUALS_BASELINE_ERROR)
    expect(getPromotionVersionError('2025.3', servicesToPromote, ['service-a'])).toBeUndefined()
  })

  test('gives an empty version no error when a selected service has no previous version', () => {
    const servicesToPromote = [createServiceToPromote('service-a', { baselineVersion: '' })]

    expect(getPromotionVersionError('', servicesToPromote, ['service-a'])).toBeUndefined()
  })

  test('splits the services by the version pattern of their baseline package for a release version only', () => {
    const servicesToPromote = [
      createServiceToPromote('semantic', { releaseVersionPattern: String.raw`^\d+\.\d+\.\d+$` }),
      createServiceToPromote('year-quarter', { releaseVersionPattern: String.raw`^\d{4}\.[1-4]$` }),
    ]

    const releaseSplit = splitByVersionPattern(
      servicesToPromote,
      '2026.1',
      RELEASE_VERSION_STATUS,
      NO_PUBLICATION_FAILED_SERVICE_KEYS,
    )
    const draftSplit = splitByVersionPattern(
      servicesToPromote,
      '2026.1',
      DRAFT_VERSION_STATUS,
      NO_PUBLICATION_FAILED_SERVICE_KEYS,
    )

    expect(getServiceKeys(releaseSplit.matching)).toEqual(['year-quarter'])
    expect(getServiceKeys(releaseSplit.notMatching)).toEqual(['semantic'])
    expect([...releaseSplit.promotableServiceKeys]).toEqual(['year-quarter'])
    expect(getServiceKeys(draftSplit.matching)).toEqual(['semantic', 'year-quarter'])
  })

  test('matches a version against a pattern that the browser cannot compile', () => {
    const servicesToPromote = [createServiceToPromote('service-a', { releaseVersionPattern: '(' })]

    const { matching } = splitByVersionPattern(
      servicesToPromote,
      '2026.1',
      RELEASE_VERSION_STATUS,
      NO_PUBLICATION_FAILED_SERVICE_KEYS,
    )

    expect(getServiceKeys(matching)).toEqual(['service-a'])
  })

  test('keeps a service with errors among the matching ones and lets it be promoted only as a draft', () => {
    const servicesToPromote = [
      createServiceToPromote('clean'),
      createServiceToPromote('document-errors', { snapshotHasErrors: true }),
      createServiceToPromote('changelog-errors', { snapshotChangelogHasErrors: true }),
    ]

    const draftSplit = splitByVersionPattern(
      servicesToPromote,
      '2026.1',
      DRAFT_VERSION_STATUS,
      NO_PUBLICATION_FAILED_SERVICE_KEYS,
    )
    const releaseSplit = splitByVersionPattern(
      servicesToPromote,
      '2026.1',
      RELEASE_VERSION_STATUS,
      NO_PUBLICATION_FAILED_SERVICE_KEYS,
    )

    expect(getServiceKeys(releaseSplit.matching)).toEqual(['clean', 'document-errors', 'changelog-errors'])
    expect([...draftSplit.promotableServiceKeys]).toEqual(['clean', 'document-errors', 'changelog-errors'])
    expect([...releaseSplit.promotableServiceKeys]).toEqual(['clean'])
  })

  test('lets a service be promoted only with a status that the user has the grant for', () => {
    const servicesToPromote = [
      createServiceToPromote('draft-only', { availablePromoteStatuses: [DRAFT_VERSION_STATUS] }),
    ]

    const draftSplit = splitByVersionPattern(
      servicesToPromote,
      '2026.1',
      DRAFT_VERSION_STATUS,
      NO_PUBLICATION_FAILED_SERVICE_KEYS,
    )
    const releaseSplit = splitByVersionPattern(
      servicesToPromote,
      '2026.1',
      RELEASE_VERSION_STATUS,
      NO_PUBLICATION_FAILED_SERVICE_KEYS,
    )

    expect([...draftSplit.promotableServiceKeys]).toEqual(['draft-only'])
    expect([...releaseSplit.promotableServiceKeys]).toEqual([])
  })

  test('puts a service whose publication failed among the not matching services, also for a draft', () => {
    const servicesToPromote = [createServiceToPromote('service-a'), createServiceToPromote('service-failed')]

    const { notMatching } = splitByVersionPattern(
      servicesToPromote,
      '2026.1',
      DRAFT_VERSION_STATUS,
      new Set(['service-failed']),
    )

    expect(getServiceKeys(notMatching)).toEqual(['service-failed'])
  })

  test('groups the selected services by baseline version for the promote requests', () => {
    const servicesToPromote = [
      createServiceToPromote('service-a', { baselineVersion: '2025.3' }),
      createServiceToPromote('service-b', { baselineVersion: '1.2.3' }),
      createServiceToPromote('service-c', { baselineVersion: '2025.3' }),
      createServiceToPromote('service-d', { baselineVersion: '' }),
    ]

    expect(getServiceKeysByBaselineVersion(servicesToPromote, ['service-a', 'service-b', 'service-c'])).toEqual({
      '2025.3': ['service-a', 'service-c'],
      '1.2.3': ['service-b'],
    })
  })

  test('lists the services of no promoted version, of a failed request, and of a failed publication', () => {
    const servicesToPromote = ['service-a', 'service-b', 'service-c', 'service-d'].map(key =>
      createServiceToPromote(key),
    )
    const promotedVersions = [
      createPromotedVersion(['service-a', 'service-c', 'service-d'], ['service-a', 'service-d']),
    ]
    const allPublishDetails = [
      createPublishDetails('service-a-publish', COMPLETE_PUBLISH_STATUS),
      createPublishDetails('service-d-publish', ERROR_PUBLISH_STATUS),
    ]

    expect(getServiceKeys(getServicesOutsidePromotedVersions(servicesToPromote, promotedVersions, allPublishDetails)))
      .toEqual(['service-b', 'service-c', 'service-d'])
  })

  test('names as failed only the services whose publication in a promoted version failed', () => {
    const promotedVersions = [createPromotedVersion(
      ['service-a', 'service-b', 'service-c'],
      ['service-a', 'service-b', 'service-c'],
    )]

    expect([...getPublicationFailedServiceKeys(promotedVersions, [
      createPublishDetails('service-a-publish', COMPLETE_PUBLISH_STATUS),
      createPublishDetails('service-b-publish', ERROR_PUBLISH_STATUS),
    ])]).toEqual(['service-b'])
  })

  test('takes no promotion as partly published when every service was published, with errors or without', () => {
    const promotedVersion = createPromotedVersion(['service-a', 'service-b'], ['service-a', 'service-b'])

    expect(isPartlyPublished(promotedVersion, [
      createPublishDetails('service-a-publish', COMPLETE_PUBLISH_STATUS, { hasErrors: true }),
      createPublishDetails('service-b-publish', COMPLETE_PUBLISH_STATUS),
    ])).toBe(false)
  })

  test('takes a promotion as partly published when the publication of one service failed', () => {
    const promotedVersion = createPromotedVersion(['service-a', 'service-b'], ['service-a', 'service-b'])

    expect(isPartlyPublished(promotedVersion, [
      createPublishDetails('service-a-publish', COMPLETE_PUBLISH_STATUS),
      createPublishDetails('service-b-publish', ERROR_PUBLISH_STATUS),
    ])).toBe(true)
  })

  test('takes a promotion as partly published when the request of one service failed', () => {
    const promotedVersion = createPromotedVersion(['service-a', 'service-b'], ['service-a'])

    expect(isPartlyPublished(promotedVersion, [
      createPublishDetails('service-a-publish', COMPLETE_PUBLISH_STATUS),
    ])).toBe(true)
  })

  test('takes no promotion as partly published when no service was published', () => {
    const promotedVersion = createPromotedVersion(['service-a', 'service-b'], ['service-a'])

    expect(isPartlyPublished(promotedVersion, [
      createPublishDetails('service-a-publish', ERROR_PUBLISH_STATUS),
    ])).toBe(false)
  })

  test('keeps the configs of the promote requests that succeeded when another one failed', () => {
    const promotion: Omit<PromotedVersion, 'configs'> = {
      version: '2026.1',
      status: RELEASE_VERSION_STATUS,
      serviceKeys: ['service-a', 'service-b'],
    }
    const config = { serviceConfigs: [createServiceConfig('service-a')], builderId: 'builder' }

    expect(
      toPromotedVersion(promotion, [
        { status: 'fulfilled', value: config },
        { status: 'rejected', reason: new Error('Request failed') },
      ]).configs,
    ).toEqual([config])
  })

  test('fails the promotion when every promote request failed', () => {
    const promotion: Omit<PromotedVersion, 'configs'> = {
      version: '2026.1',
      status: RELEASE_VERSION_STATUS,
      serviceKeys: ['service-a'],
    }
    const error = new Error('Request failed')

    expect(() => toPromotedVersion(promotion, [{ status: 'rejected', reason: error }])).toThrow(error)
  })

  test('fails the step after a click whose every promote request failed', () => {
    expect(getPromoteVersionStepStatus({
      promotedVersions: [],
      allPublishDetails: [],
      isPromoting: false,
      isPromotionFailed: true,
    })).toBe(ERROR_STEP_STATUS)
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

type ServiceToPromoteFixture = Partial<
  & Pick<ServiceToPromote, 'baselineVersion' | 'snapshotHasErrors' | 'snapshotChangelogHasErrors'>
  & { releaseVersionPattern: string; availablePromoteStatuses: VersionStatuses }
>

function createServiceToPromote(
  serviceKey: string,
  {
    baselineVersion = BASELINE_VERSION,
    snapshotHasErrors = false,
    snapshotChangelogHasErrors = false,
    releaseVersionPattern = '.*',
    availablePromoteStatuses = VERSION_STATUSES,
  }: ServiceToPromoteFixture = {},
): ServiceToPromote {
  return {
    service: {
      key: serviceKey,
      specs: [],
      baseline: {
        packageKey: `${serviceKey}-baseline`,
        name: serviceKey,
        versions: [],
        url: '',
        releaseVersionPattern: releaseVersionPattern,
      },
      availablePromoteStatuses: availablePromoteStatuses,
    },
    baselineVersion: baselineVersion,
    changeSummary: undefined,
    bwcStatus: undefined,
    snapshotHasErrors: snapshotHasErrors,
    snapshotChangelogHasErrors: snapshotChangelogHasErrors,
    snapshotPackageKey: `${serviceKey}-package`,
    snapshotVersionKey: 'snapshot-1',
  }
}

function createPromotedVersion(
  serviceKeys: ReadonlyArray<string>,
  promotedServiceKeys: ReadonlyArray<string>,
): PromotedVersion {
  return {
    version: '2026.1',
    status: RELEASE_VERSION_STATUS,
    serviceKeys: serviceKeys,
    configs: [{ serviceConfigs: promotedServiceKeys.map(createServiceConfig), builderId: 'builder' }],
  }
}

function getServiceKeys(servicesToPromote: ReadonlyArray<ServiceToPromote>): ReadonlyArray<string> {
  return servicesToPromote.map(({ service }) => service.key)
}
