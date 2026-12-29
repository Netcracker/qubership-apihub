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
import type { SnapshotPublication } from '../../ServicesPageProvider/CreateSnapshotStateProvider'
import { getSnapshotPublishDetails, isSnapshotCreated } from '../CreateSnapshotStep/snapshotPublications'
import { getServicePublishDetails } from '../publications'
import {
  BACKWARD_COMPATIBLE_BWC_STATUS,
  BACKWARD_INCOMPATIBLE_BWC_STATUS,
  type BwcStatus,
  type BwcStatusCounts,
} from './bwcStatuses'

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
