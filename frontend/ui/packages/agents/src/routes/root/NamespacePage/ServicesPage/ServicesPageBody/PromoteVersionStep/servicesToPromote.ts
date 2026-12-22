import groupBy from 'lodash-es/groupBy'
import mapValues from 'lodash-es/mapValues'

import {
  BREAKING_CHANGE_SEVERITY,
  type ChangesSummary,
} from '@netcracker/qubership-apihub-ui-shared/entities/change-severities'
import type { PackageKey, ServiceKey, SnapshotKey } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import {
  RELEASE_VERSION_STATUS,
  type VersionStatus,
} from '@netcracker/qubership-apihub-ui-shared/entities/version-status'
import { isEmpty } from '@netcracker/qubership-apihub-ui-shared/utils/arrays'
import {
  COMPLETE_PUBLISH_STATUS,
  ERROR_PUBLISH_STATUS,
  type PublishDetails,
  RUNNING_PUBLISH_STATUS,
} from '@netcracker/qubership-apihub-ui-shared/utils/packages-builder'
import {
  checkReleaseVersionFormat,
  checkVersionRestrictedSymbols,
} from '@netcracker/qubership-apihub-ui-shared/utils/validations'

import type { VersionKey } from '@agents/entities/keys'
import type { PublishConfig, ServiceConfig } from '@agents/entities/publish-config'
import type { Service } from '@agents/entities/services'
import type { SnapshotPublicationInfo } from '@agents/entities/snapshot-publication-info'
import { calculatePreviousVersion } from '@agents/entities/snapshots'
import type {
  PromotedVersion,
  SnapshotPublication,
} from '../../ServicesPageProvider/ServicesPublicationOptionsProvider'
import { ERROR_STEP_STATUS, RUNNING_STEP_STATUS, type StepStatus } from '../../ServicesPageProvider/servicesSteps'
import {
  getPublicationsStepStatus,
  getPublishedServiceConfigs,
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

type PromoteVersionStepState = Readonly<{
  promotedVersions: ReadonlyArray<PromotedVersion>
  allPublishDetails: ReadonlyArray<PublishDetails>
  isPromoting: boolean
  isPromotionFailed: boolean
}>

/**
 * Leaves out a snapshot whose own publication failed: its details are read by its name, so the backend would return
 * those of an earlier snapshot with that name.
 */
export function getSnapshotsWithDetails(
  snapshotPublications: ReadonlyArray<SnapshotPublication>,
  allPublishDetails: ReadonlyArray<PublishDetails>,
): ReadonlyArray<SnapshotPublication> {
  return getSnapshotsToPromote(snapshotPublications, allPublishDetails).filter(({ config: { snapshotConfig } }) =>
    allPublishDetails.some(({ publishId, status }) =>
      publishId === snapshotConfig?.publishId && status === COMPLETE_PUBLISH_STATUS,
    ),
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

/**
 * Also returns the services of a promote request that failed and those whose publication failed, which leave their
 * promoted version.
 */
export function getServicesOutsidePromotedVersions(
  servicesToPromote: ReadonlyArray<ServiceToPromote>,
  promotedVersions: ReadonlyArray<PromotedVersion>,
  allPublishDetails: ReadonlyArray<PublishDetails>,
): ReadonlyArray<ServiceToPromote> {
  const promotedServiceKeys = new Set(
    promotedVersions.flatMap(promotedVersion =>
      getPromotedVersionServiceConfigs(promotedVersion, allPublishDetails).map(({ serviceId }) => serviceId),
    ),
  )
  return servicesToPromote.filter(({ service }) => !promotedServiceKeys.has(service.key))
}

export function getPromotionServiceConfigs(
  promotedVersions: ReadonlyArray<PromotedVersion>,
): ReadonlyArray<ServiceConfig> {
  return promotedVersions.flatMap(({ configs }) => configs.flatMap(({ serviceConfigs }) => serviceConfigs))
}

/** Leaves out the configs of the services whose publication failed. */
export function getPromotedVersionServiceConfigs(
  { configs }: PromotedVersion,
  allPublishDetails: ReadonlyArray<PublishDetails>,
): ReadonlyArray<ServiceConfig> {
  return configs
    .flatMap(({ serviceConfigs }) => serviceConfigs)
    .filter(serviceConfig => !isPublicationFailed(allPublishDetails, serviceConfig))
}

export function getPublicationFailedServiceKeys(
  promotedVersions: ReadonlyArray<PromotedVersion>,
  allPublishDetails: ReadonlyArray<PublishDetails>,
): ReadonlySet<ServiceKey> {
  return new Set(
    getPromotionServiceConfigs(promotedVersions)
      .filter(serviceConfig => isPublicationFailed(allPublishDetails, serviceConfig))
      .map(({ serviceId }) => serviceId),
  )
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

export function getPromotionVersionError(
  version: VersionKey,
  servicesToPromote: ReadonlyArray<ServiceToPromote>,
  selectedServiceKeys: ReadonlyArray<ServiceKey>,
): string | undefined {
  const restrictedSymbolsCheck = checkVersionRestrictedSymbols(version)
  if (typeof restrictedSymbolsCheck === 'string') {
    return restrictedSymbolsCheck
  }
  const equalsSelectedBaselineVersion = servicesToPromote.some(({ service, baselineVersion }) =>
    baselineVersion === version && selectedServiceKeys.includes(service.key),
  )
  // A service with no previous version has an empty baseline version, which an empty field must not match
  if (version !== '' && equalsSelectedBaselineVersion) {
    return PROMOTION_VERSION_EQUALS_BASELINE_ERROR
  }
  return undefined
}

/**
 * A service of `publicationFailedServiceKeys` stands among the not matching services whatever the status and the
 * version.
 */
export function splitByVersionPattern(
  servicesToPromote: ReadonlyArray<ServiceToPromote>,
  version: VersionKey,
  status: VersionStatus,
  publicationFailedServiceKeys: ReadonlySet<ServiceKey>,
): VersionPatternSplit {
  const isMatching = (serviceToPromote: ServiceToPromote): boolean =>
    !publicationFailedServiceKeys.has(serviceToPromote.service.key) &&
    (status !== RELEASE_VERSION_STATUS || matchesVersionPattern(serviceToPromote, version))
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

export function getServiceKeysByBaselineVersion(
  servicesToPromote: ReadonlyArray<ServiceToPromote>,
  serviceKeys: ReadonlyArray<ServiceKey>,
): Record<VersionKey, ServiceKey[]> {
  const selectedServicesToPromote = servicesToPromote.filter(({ service }) => serviceKeys.includes(service.key))
  return mapValues(
    groupBy(selectedServicesToPromote, ({ baselineVersion }) => baselineVersion),
    group => group.map(({ service }) => service.key),
  )
}

/**
 * The backend runs the publications of the promote requests that succeeded, so the promoted version keeps their
 * configs, and the function throws the reason of a failed request only when every request failed.
 */
export function toPromotedVersion(
  { version, status, serviceKeys }: Omit<PromotedVersion, 'configs'>,
  results: ReadonlyArray<PromiseSettledResult<PublishConfig>>,
): PromotedVersion {
  const configs = results.flatMap(result => (result.status === 'fulfilled' ? [result.value] : []))
  const rejection = results.find((result): result is PromiseRejectedResult => result.status === 'rejected')
  if (rejection && isEmpty(configs)) {
    throw rejection.reason
  }
  return { version: version, status: status, serviceKeys: serviceKeys, configs: configs }
}

export function hasPromotionGrant(service: Service, status: VersionStatus): boolean {
  return service.availablePromoteStatuses?.includes(status) ?? false
}

/** Whether some of the services selected for promotion were published, with errors or without, and others were not. */
export function isPartlyPublished(
  { serviceKeys, configs }: PromotedVersion,
  allPublishDetails: ReadonlyArray<PublishDetails>,
): boolean {
  const publishedServiceKeys = new Set(
    getPublishedServiceConfigs(configs, allPublishDetails).map(({ serviceId }) => serviceId),
  )
  return publishedServiceKeys.size > 0 && serviceKeys.some(key => !publishedServiceKeys.has(key))
}

export function getPromoteVersionStepStatus({
  promotedVersions,
  allPublishDetails,
  isPromoting,
  isPromotionFailed,
}: PromoteVersionStepState): StepStatus {
  // The promote requests count as the run, so the tab spins and the controls stay disabled from the click on
  if (isPromoting) {
    return RUNNING_STEP_STATUS
  }
  if (isPromotionFailed) {
    return ERROR_STEP_STATUS
  }
  return getPublicationsStepStatus(promotedVersions.flatMap(({ configs }) => configs), allPublishDetails)
}

function getSnapshotsToPromote(
  snapshotPublications: ReadonlyArray<SnapshotPublication>,
  allPublishDetails: ReadonlyArray<PublishDetails>,
): ReadonlyArray<SnapshotPublication> {
  return snapshotPublications.filter(snapshotPublication =>
    getSnapshotPublishDetails(snapshotPublication, allPublishDetails).status !== RUNNING_PUBLISH_STATUS &&
    isSnapshotCreated(snapshotPublication, allPublishDetails),
  )
}

function getBwcStatus(changeSummary: ChangesSummary | undefined): BwcStatus | undefined {
  if (!changeSummary) {
    return undefined
  }
  return changeSummary[BREAKING_CHANGE_SEVERITY] > 0
    ? BACKWARD_INCOMPATIBLE_BWC_STATUS
    : BACKWARD_COMPATIBLE_BWC_STATUS
}

function matchesVersionPattern({ service }: ServiceToPromote, version: VersionKey): boolean {
  // Every service to promote has a baseline package; the guard narrows the type
  if (!service.baseline) {
    return false
  }
  try {
    return checkReleaseVersionFormat(version, service.baseline.releaseVersionPattern) === true
  } catch {
    // The browser cannot compile some Go patterns; such a pattern lets the version match, and the portal backend
    // checks a release version itself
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

function isPublicationFailed(allPublishDetails: ReadonlyArray<PublishDetails>, serviceConfig: ServiceConfig): boolean {
  return getServicePublishDetails(allPublishDetails, serviceConfig).status === ERROR_PUBLISH_STATUS
}
