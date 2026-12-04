import {
  BREAKING_CHANGE_SEVERITY,
  type ChangesSummary,
} from '@netcracker/qubership-apihub-ui-shared/entities/change-severities'
import type { PackageKey, ServiceKey, SnapshotKey } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import {
  RELEASE_VERSION_STATUS,
  type VersionStatus,
} from '@netcracker/qubership-apihub-ui-shared/entities/version-status'
import {
  COMPLETE_PUBLISH_STATUS,
  type PublishDetails,
  RUNNING_PUBLISH_STATUS,
} from '@netcracker/qubership-apihub-ui-shared/utils/packages-builder'
import {
  checkReleaseVersionFormat,
  checkVersionRestrictedSymbols,
} from '@netcracker/qubership-apihub-ui-shared/utils/validations'

import type { VersionKey } from '@agents/entities/keys'
import type { ServiceConfig } from '@agents/entities/publish-config'
import type { Service } from '@agents/entities/services'
import type { SnapshotPublicationInfo } from '@agents/entities/snapshot-publication-info'
import { calculatePreviousVersion } from '@agents/entities/snapshots'
import type { SnapshotPublication } from '../../ServicesPageProvider/ServicesPublicationOptionsProvider'
import {
  getServicePublishDetails,
  getSnapshotPublishDetails,
  isSnapshotCreated,
} from '../CreateSnapshotStep/snapshotPublications'

export const BACKWARD_COMPATIBLE_BWC_STATUS = 'backward-compatible'
export const BACKWARD_INCOMPATIBLE_BWC_STATUS = 'backward-incompatible'

export type BwcStatus = typeof BACKWARD_COMPATIBLE_BWC_STATUS | typeof BACKWARD_INCOMPATIBLE_BWC_STATUS

export const BWC_STATUSES: ReadonlyArray<BwcStatus> = [
  BACKWARD_INCOMPATIBLE_BWC_STATUS,
  BACKWARD_COMPATIBLE_BWC_STATUS,
]

const YEAR_QUARTER_VERSION_PATTERN_NAME = 'YYYY.Q'
const SEMANTIC_VERSION_PATTERN_NAME = 'X.Y.Z'

const VERSION_PATTERN_NAMES: ReadonlyMap<string, string> = new Map([
  [String.raw`^[0-9]{4}\.[1-4]$`, YEAR_QUARTER_VERSION_PATTERN_NAME],
  [String.raw`^\d{4}\.[1-4]$`, YEAR_QUARTER_VERSION_PATTERN_NAME],
  [String.raw`^[1-9][0-9]{3}\.[1-4]$`, YEAR_QUARTER_VERSION_PATTERN_NAME],
  [String.raw`^[1-9]\d{3}\.[1-4]$`, YEAR_QUARTER_VERSION_PATTERN_NAME],
  [String.raw`^[0-9]+\.[0-9]+\.[0-9]+$`, SEMANTIC_VERSION_PATTERN_NAME],
  [String.raw`^\d+\.\d+\.\d+$`, SEMANTIC_VERSION_PATTERN_NAME],
  [String.raw`^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$`, SEMANTIC_VERSION_PATTERN_NAME],
  [String.raw`^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$`, SEMANTIC_VERSION_PATTERN_NAME],
])

export const PROMOTION_VERSION_RESTRICTED_SYMBOLS_ERROR = 'Not allowed symbols'
export const PROMOTION_VERSION_EQUALS_BASELINE_ERROR = 'The version must not be the same as the previous one'

export type BwcStatusCounts = Readonly<Record<BwcStatus, number>>

export type ServiceToPromote = Readonly<{
  service: Service
  /** Empty for "No previous version". */
  baselineVersion: VersionKey
  changeSummary: ChangesSummary | undefined
  bwcStatus: BwcStatus | undefined
  snapshotHasErrors: boolean
  snapshotChangelogHasErrors: boolean
  snapshotPackageKey: PackageKey
  snapshotVersionKey: VersionKey
}>

export type VersionPatternSplit = Readonly<{
  matching: ReadonlyArray<ServiceToPromote>
  notMatching: ReadonlyArray<ServiceToPromote>
  /** The services of `matching` that can be promoted with the status. */
  promotableServiceKeys: ReadonlySet<ServiceKey>
}>

type ServicesToPromoteSource = Readonly<{
  services: ReadonlyArray<Service>
  snapshotPublications: ReadonlyArray<SnapshotPublication>
  allPublishDetails: ReadonlyArray<PublishDetails>
  snapshotPublicationInfos: ReadonlyMap<SnapshotKey, SnapshotPublicationInfo>
}>

type SnapshotService = Readonly<{
  snapshotPublication: SnapshotPublication
  serviceConfig: ServiceConfig
}>

export function getSnapshotsToPromote(
  snapshotPublications: ReadonlyArray<SnapshotPublication>,
  allPublishDetails: ReadonlyArray<PublishDetails>,
): ReadonlyArray<SnapshotPublication> {
  return snapshotPublications.filter(snapshotPublication =>
    getSnapshotPublishDetails(snapshotPublication, allPublishDetails).status !== RUNNING_PUBLISH_STATUS &&
    isSnapshotCreated(snapshotPublication, allPublishDetails),
  )
}

export function getServicesToPromote({
  services,
  snapshotPublications,
  allPublishDetails,
  snapshotPublicationInfos,
}: ServicesToPromoteSource): ReadonlyArray<ServiceToPromote> {
  const snapshotServices = new Map<ServiceKey, SnapshotService>(
    getSnapshotsToPromote(snapshotPublications, allPublishDetails).flatMap(snapshotPublication =>
      snapshotPublication.config.serviceConfigs.map((
        serviceConfig,
      ): [ServiceKey, SnapshotService] => [serviceConfig.serviceId, {
        snapshotPublication: snapshotPublication,
        serviceConfig: serviceConfig,
      }]),
    ),
  )

  return services.flatMap(service => {
    const snapshotService = snapshotServices.get(service.key)
    if (!service.baseline || !snapshotService) {
      return []
    }
    const { snapshotPublication: { name, baseline }, serviceConfig } = snapshotService
    const publishDetails = getServicePublishDetails(allPublishDetails, serviceConfig)
    if (publishDetails.status !== COMPLETE_PUBLISH_STATUS) {
      return []
    }
    const baselineVersion = calculatePreviousVersion(baseline)
    const changeSummary = baselineVersion
      ? snapshotPublicationInfos.get(name)?.services.find(({ key }) => key === service.key)?.changeSummary
      : undefined
    return [{
      service: service,
      baselineVersion: baselineVersion,
      changeSummary: changeSummary,
      bwcStatus: baselineVersion ? getBwcStatus(changeSummary) : BACKWARD_COMPATIBLE_BWC_STATUS,
      snapshotHasErrors: publishDetails.hasErrors ?? false,
      snapshotChangelogHasErrors: publishDetails.changelogHasErrors ?? false,
      snapshotPackageKey: serviceConfig.packageId,
      snapshotVersionKey: name,
    }]
  })
}

export function filterByBwcStatus(
  servicesToPromote: ReadonlyArray<ServiceToPromote>,
  bwcStatus: BwcStatus | undefined,
): ReadonlyArray<ServiceToPromote> {
  if (bwcStatus === undefined) {
    return servicesToPromote
  }
  return servicesToPromote.filter(serviceToPromote => serviceToPromote.bwcStatus === bwcStatus)
}

export function getBwcStatusCounts(servicesToPromote: ReadonlyArray<ServiceToPromote>): BwcStatusCounts {
  return {
    [BACKWARD_COMPATIBLE_BWC_STATUS]: filterByBwcStatus(servicesToPromote, BACKWARD_COMPATIBLE_BWC_STATUS).length,
    [BACKWARD_INCOMPATIBLE_BWC_STATUS]: filterByBwcStatus(servicesToPromote, BACKWARD_INCOMPATIBLE_BWC_STATUS).length,
  }
}

export function getVersionPatternName(releaseVersionPattern: string): string {
  return VERSION_PATTERN_NAMES.get(releaseVersionPattern) ?? releaseVersionPattern
}

/**
 * Returns the error of a promotion version, or `undefined` for a valid one. A version equal to the baseline version of
 * a selected service is an error. The baseline versions of the other services do not count, since their packages can
 * take that version. An empty version has no error: the field is required, and "Promote Version" stays disabled while
 * it is empty.
 */
export function getPromotionVersionError(
  version: VersionKey,
  servicesToPromote: ReadonlyArray<ServiceToPromote>,
  selectedServiceKeys: ReadonlyArray<ServiceKey>,
): string | undefined {
  if (typeof checkVersionRestrictedSymbols(version) === 'string') {
    return PROMOTION_VERSION_RESTRICTED_SYMBOLS_ERROR
  }
  const equalsSelectedBaselineVersion = servicesToPromote.some(({ service, baselineVersion }) =>
    baselineVersion === version && selectedServiceKeys.includes(service.key),
  )
  if (version !== '' && equalsSelectedBaselineVersion) {
    return PROMOTION_VERSION_EQUALS_BASELINE_ERROR
  }
  return undefined
}

/**
 * Splits the services by whether the version matches the version pattern of their baseline package, whatever the
 * status. `promotableServiceKeys` lists the matching services that can be promoted with the status: the user has the
 * grant for it, and for Release the snapshot of the service has no errors.
 */
export function splitByVersionPattern(
  servicesToPromote: ReadonlyArray<ServiceToPromote>,
  version: VersionKey,
  status: VersionStatus,
): VersionPatternSplit {
  const isMatching = (serviceToPromote: ServiceToPromote): boolean => matchesVersionPattern(serviceToPromote, version)
  const matching = servicesToPromote.filter(isMatching)
  return {
    matching: matching,
    notMatching: servicesToPromote.filter(serviceToPromote => !isMatching(serviceToPromote)),
    promotableServiceKeys: new Set(
      matching
        .filter(serviceToPromote => isPromotable(serviceToPromote, status))
        .map(({ service }) => service.key),
    ),
  }
}

export function hasPromotionGrant(service: Service, status: VersionStatus): boolean {
  return service.availablePromoteStatuses?.includes(status) ?? false
}

function getBwcStatus(changeSummary: ChangesSummary | undefined): BwcStatus | undefined {
  if (!changeSummary) {
    return undefined
  }
  return changeSummary[BREAKING_CHANGE_SEVERITY] > 0
    ? BACKWARD_INCOMPATIBLE_BWC_STATUS
    : BACKWARD_COMPATIBLE_BWC_STATUS
}

// The pattern is matched unanchored, as the portal backend and the release dialog of the Portal match it. The portal
// backend compiles the pattern as a Go regular expression, so the browser can reject some of its syntax; such a
// pattern lets the version match, since a draft is not checked against it and the portal backend checks a release
// version itself.
function matchesVersionPattern({ service }: ServiceToPromote, version: VersionKey): boolean {
  // Every service to promote has a baseline package; the guard narrows the type
  if (!service.baseline) {
    return false
  }
  try {
    return checkReleaseVersionFormat(version, service.baseline.releaseVersionPattern) === true
  } catch {
    return true
  }
}

function isPromotable(
  { service, snapshotHasErrors, snapshotChangelogHasErrors }: ServiceToPromote,
  status: VersionStatus,
): boolean {
  const hasSnapshotErrors = snapshotHasErrors || snapshotChangelogHasErrors
  return hasPromotionGrant(service, status) && (status !== RELEASE_VERSION_STATUS || !hasSnapshotErrors)
}
