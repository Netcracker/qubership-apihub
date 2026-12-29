import {
  DRAFT_VERSION_STATUS,
  RELEASE_VERSION_STATUS,
} from '@netcracker/qubership-apihub-ui-shared/entities/version-status'
import {
  COMPLETE_PUBLISH_STATUS,
  ERROR_PUBLISH_STATUS,
  type PublishDetails,
  type PublishStatus,
} from '@netcracker/qubership-apihub-ui-shared/utils/packages-builder'

import type { ServiceConfig } from '@agents/entities/publish-config'
import type { PromotedVersion } from '../../ServicesPageProvider/PromoteVersionStateProvider'
import { ERROR_STEP_STATUS, RUNNING_STEP_STATUS } from '../../ServicesPageProvider/servicesSteps'
import {
  getLatestServiceConfigs,
  getPromoteVersionStepStatus,
  getServicesOutsidePromotedVersions,
  isPartlyPublished,
  toPromotedVersion,
} from './promotedVersions'
import type { ServiceToPromote } from './servicesToPromote'

describe('promotedVersions', () => {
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

  test('takes the config of the last promotion of each service', () => {
    const promotedVersions = [
      [
        { ...createServiceConfig('service-a'), publishId: 'service-a-publish-1' },
        { ...createServiceConfig('service-b'), publishId: 'service-b-publish-1' },
      ],
      [{ ...createServiceConfig('service-a'), publishId: 'service-a-publish-2' }],
    ].map((serviceConfigs): PromotedVersion => ({
      version: '2026.1',
      status: DRAFT_VERSION_STATUS,
      serviceKeys: serviceConfigs.map(({ serviceId }) => serviceId),
      configs: [{ serviceConfigs: serviceConfigs, builderId: 'builder' }],
    }))

    const latestServiceConfigs = getLatestServiceConfigs(promotedVersions)

    expect(latestServiceConfigs.get('service-a')?.publishId).toBe('service-a-publish-2')
    expect(latestServiceConfigs.get('service-b')?.publishId).toBe('service-b-publish-1')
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

  test('runs the step while the promote requests run, also after a failed one', () => {
    expect(getPromoteVersionStepStatus({
      promotedVersions: [],
      allPublishDetails: [],
      isPromoting: true,
      isPromotionFailed: true,
    })).toBe(RUNNING_STEP_STATUS)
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
  flags?: Pick<PublishDetails, 'hasErrors'>,
): PublishDetails {
  return { publishId: publishId, status: status, ...flags }
}

function createServiceToPromote(serviceKey: string): ServiceToPromote {
  return {
    service: { key: serviceKey, specs: [] },
    baselineVersion: '2025.4',
    changeSummary: undefined,
    bwcStatus: undefined,
    snapshotHasErrors: false,
    snapshotChangelogHasErrors: false,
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
