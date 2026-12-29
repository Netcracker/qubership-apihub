import {
  DRAFT_VERSION_STATUS,
  RELEASE_VERSION_STATUS,
  VERSION_STATUSES,
  type VersionStatuses,
} from '@netcracker/qubership-apihub-ui-shared/entities/version-status'
import { VERSION_RESTRICTED_SYMBOLS_ERROR } from '@netcracker/qubership-apihub-ui-shared/utils/validations'

import {
  getPromotionVersionError,
  getServiceKeysByBaselineVersion,
  PROMOTION_VERSION_EQUALS_BASELINE_ERROR,
  splitByVersionPattern,
} from './promotionForm'
import type { ServiceToPromote } from './servicesToPromote'

const BASELINE_VERSION = '2025.4'

describe('promotionForm', () => {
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

    const releaseSplit = splitByVersionPattern(servicesToPromote, '2026.1', RELEASE_VERSION_STATUS)
    const draftSplit = splitByVersionPattern(servicesToPromote, '2026.1', DRAFT_VERSION_STATUS)

    expect(getServiceKeys(releaseSplit.matching)).toEqual(['year-quarter'])
    expect(getServiceKeys(releaseSplit.notMatching)).toEqual(['semantic'])
    expect([...releaseSplit.promotableServiceKeys]).toEqual(['year-quarter'])
    expect(getServiceKeys(draftSplit.matching)).toEqual(['semantic', 'year-quarter'])
  })

  test('matches a version against a pattern that the browser cannot compile', () => {
    const servicesToPromote = [createServiceToPromote('service-a', { releaseVersionPattern: '(' })]

    const { matching } = splitByVersionPattern(servicesToPromote, '2026.1', RELEASE_VERSION_STATUS)

    expect(getServiceKeys(matching)).toEqual(['service-a'])
  })

  test('keeps a service with errors among the matching ones and lets it be promoted only as a draft', () => {
    const servicesToPromote = [
      createServiceToPromote('clean'),
      createServiceToPromote('document-errors', { snapshotHasErrors: true }),
      createServiceToPromote('changelog-errors', { snapshotChangelogHasErrors: true }),
    ]

    const draftSplit = splitByVersionPattern(servicesToPromote, '2026.1', DRAFT_VERSION_STATUS)
    const releaseSplit = splitByVersionPattern(servicesToPromote, '2026.1', RELEASE_VERSION_STATUS)

    expect(getServiceKeys(releaseSplit.matching)).toEqual(['clean', 'document-errors', 'changelog-errors'])
    expect([...draftSplit.promotableServiceKeys]).toEqual(['clean', 'document-errors', 'changelog-errors'])
    expect([...releaseSplit.promotableServiceKeys]).toEqual(['clean'])
  })

  test('lets a service be promoted only with a status that the user has the grant for', () => {
    const servicesToPromote = [
      createServiceToPromote('draft-only', { availablePromoteStatuses: [DRAFT_VERSION_STATUS] }),
    ]

    const draftSplit = splitByVersionPattern(servicesToPromote, '2026.1', DRAFT_VERSION_STATUS)
    const releaseSplit = splitByVersionPattern(servicesToPromote, '2026.1', RELEASE_VERSION_STATUS)

    expect([...draftSplit.promotableServiceKeys]).toEqual(['draft-only'])
    expect([...releaseSplit.promotableServiceKeys]).toEqual([])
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
})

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

function getServiceKeys(servicesToPromote: ReadonlyArray<ServiceToPromote>): ReadonlyArray<string> {
  return servicesToPromote.map(({ service }) => service.key)
}
