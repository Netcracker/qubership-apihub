import {
  BREAKING_CHANGE_SEVERITY,
  type ChangesSummary,
} from '@netcracker/qubership-apihub-ui-shared/entities/change-severities'
import type { PackageKey, ServiceKey, SnapshotKey } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import {
  COMPLETE_PUBLISH_STATUS,
  type PublishDetails,
  RUNNING_PUBLISH_STATUS,
} from '@netcracker/qubership-apihub-ui-shared/utils/packages-builder'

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

/** The statuses in the order of their counters. */
export const BWC_STATUSES: ReadonlyArray<BwcStatus> = [
  BACKWARD_INCOMPATIBLE_BWC_STATUS,
  BACKWARD_COMPATIBLE_BWC_STATUS,
]

export type BwcStatusCounts = Readonly<Record<BwcStatus, number>>

/** A service that a snapshot of the workflow published and that has a baseline package. */
export type ServiceToPromote = Readonly<{
  service: Service
  /** The baseline version of the snapshot of the service; empty for "No previous version". */
  baselineVersion: VersionKey
  /** Undefined without a baseline version and while the details of the snapshot are unknown. */
  changeSummary: ChangesSummary | undefined
  /** Backward compatible without a baseline version; undefined while the details of the snapshot are unknown. */
  bwcStatus: BwcStatus | undefined
  snapshotHasErrors: boolean
  snapshotChangelogHasErrors: boolean
  snapshotPackageKey: PackageKey
  snapshotVersionKey: VersionKey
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

const YEAR_QUARTER_VERSION_PATTERN_NAME = 'YYYY.Q'
const SEMANTIC_VERSION_PATTERN_NAME = 'X.Y.Z'

// A package owner writes any pattern, so only these exact strings get a name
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

/**
 * Returns the snapshots whose services Promote Version lists: those whose publications all ended, the snapshot itself
 * included, and that published a service.
 */
export function getSnapshotsToPromote(
  snapshotPublications: ReadonlyArray<SnapshotPublication>,
  allPublishDetails: ReadonlyArray<PublishDetails>,
): ReadonlyArray<SnapshotPublication> {
  return snapshotPublications.filter(snapshotPublication =>
    getSnapshotPublishDetails(snapshotPublication, allPublishDetails).status !== RUNNING_PUBLISH_STATUS &&
    isSnapshotCreated(snapshotPublication, allPublishDetails),
  )
}

/**
 * Returns, in the order of discovery, each service with a baseline package that one of the snapshots of
 * `getSnapshotsToPromote` published. The changes and the BWC status come from the details of its snapshot. With "No
 * previous version" the service has no changes and is backward compatible.
 */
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

/** Returns the services of a BWC status, or every service while no status is selected. */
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

/** Returns "YYYY.Q" or "X.Y.Z" for the patterns of that form, and any other pattern as it is. */
export function getVersionPatternName(releaseVersionPattern: string): string {
  return VERSION_PATTERN_NAMES.get(releaseVersionPattern) ?? releaseVersionPattern
}

function getBwcStatus(changeSummary: ChangesSummary | undefined): BwcStatus | undefined {
  if (!changeSummary) {
    return undefined
  }
  return changeSummary[BREAKING_CHANGE_SEVERITY] > 0
    ? BACKWARD_INCOMPATIBLE_BWC_STATUS
    : BACKWARD_COMPATIBLE_BWC_STATUS
}
