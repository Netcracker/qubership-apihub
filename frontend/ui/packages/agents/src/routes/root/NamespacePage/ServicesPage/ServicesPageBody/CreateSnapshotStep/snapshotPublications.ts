import { isNotEmpty } from '@netcracker/qubership-apihub-ui-shared/utils/arrays'
import {
  ERROR_PUBLISH_STATUS,
  type PublishDetails,
} from '@netcracker/qubership-apihub-ui-shared/utils/packages-builder'

import type { Service } from '@agents/entities/services'
import type { SnapshotPublication } from '../../ServicesPageProvider/CreateSnapshotStateProvider'
import { ERROR_STEP_STATUS, RUNNING_STEP_STATUS, type StepStatus } from '../../ServicesPageProvider/servicesSteps'
import {
  getCombinedPublishStatus,
  getPublicationsStepStatus,
  getPublishedServiceConfigs,
  getPublishIds,
  getServicePublishDetails,
} from '../publications'

export const NOT_ALL_SNAPSHOTS_CREATED_TITLE = 'Not all snapshots have been successfully created'
export const SNAPSHOT_DASHBOARD_NOT_PUBLISHED_TITLE = 'All services were published, but the snapshot dashboard was not'

type CreateSnapshotStepState = Readonly<{
  snapshotPublications: ReadonlyArray<SnapshotPublication>
  allPublishDetails: ReadonlyArray<PublishDetails>
  isCreating: boolean
  isCreationFailed: boolean
}>

/** Returns the services that went into no snapshot; a service whose publication failed stays in its snapshot. */
export function getServicesOutsideSnapshots(
  services: ReadonlyArray<Service>,
  snapshotPublications: ReadonlyArray<SnapshotPublication>,
): ReadonlyArray<Service> {
  const snapshotServiceKeys = new Set(
    snapshotPublications.flatMap(({ config }) => config.serviceConfigs.map(({ serviceId }) => serviceId)),
  )
  return services.filter(({ key }) => !snapshotServiceKeys.has(key))
}

/**
 * Returns the publication of a snapshot as a whole, for the status in its header: running until each publication of
 * the snapshot is final, the snapshot itself included, failed when one of them failed, and with the errors and the
 * changelog errors of its services.
 */
export function getSnapshotPublishDetails(
  { config }: SnapshotPublication,
  allPublishDetails: ReadonlyArray<PublishDetails>,
): PublishDetails {
  const servicePublishDetails = config.serviceConfigs.map(
    serviceConfig => getServicePublishDetails(allPublishDetails, serviceConfig),
  )
  return {
    publishId: config.snapshotConfig?.publishId ?? '',
    status: getCombinedPublishStatus(allPublishDetails, getPublishIds(config)),
    hasErrors: servicePublishDetails.some(({ hasErrors }) => hasErrors ?? false),
    changelogHasErrors: servicePublishDetails.some(({ changelogHasErrors }) => changelogHasErrors ?? false),
  }
}

export function getCreateSnapshotStepStatus({
  snapshotPublications,
  allPublishDetails,
  isCreating,
  isCreationFailed,
}: CreateSnapshotStepState): StepStatus {
  if (isCreating) {
    return RUNNING_STEP_STATUS
  }
  if (isCreationFailed) {
    return ERROR_STEP_STATUS
  }
  return getPublicationsStepStatus(snapshotPublications.map(({ config }) => config), allPublishDetails)
}

/** Whether a service of the snapshot was published, so the snapshot was created with it. */
export function isSnapshotCreated(
  snapshotPublication: SnapshotPublication,
  allPublishDetails: ReadonlyArray<PublishDetails>,
): boolean {
  return isNotEmpty(getPublishedServiceConfigs([snapshotPublication.config], allPublishDetails))
}

export function getSnapshotPublicationWarning(
  snapshotPublication: SnapshotPublication,
  allPublishDetails: ReadonlyArray<PublishDetails>,
): string | undefined {
  const { status } = getSnapshotPublishDetails(snapshotPublication, allPublishDetails)
  if (status !== ERROR_PUBLISH_STATUS || !isSnapshotCreated(snapshotPublication, allPublishDetails)) {
    return undefined
  }
  const { config } = snapshotPublication
  // The dashboard refers to every service and can fail because of one, so a failed service decides first
  return getPublishedServiceConfigs([config], allPublishDetails).length < config.serviceConfigs.length
    ? NOT_ALL_SNAPSHOTS_CREATED_TITLE
    : SNAPSHOT_DASHBOARD_NOT_PUBLISHED_TITLE
}

/** Whether a published service of the snapshots has a baseline package, which Promote Version needs. */
export function hasPromotableService(
  snapshotPublications: ReadonlyArray<SnapshotPublication>,
  allPublishDetails: ReadonlyArray<PublishDetails>,
  services: ReadonlyArray<Service>,
): boolean {
  const serviceKeysWithBaseline = new Set(
    services.filter(({ baseline }) => baseline !== undefined).map(({ key }) => key),
  )
  return getPublishedServiceConfigs(snapshotPublications.map(({ config }) => config), allPublishDetails)
    .some(({ serviceId }) => serviceKeysWithBaseline.has(serviceId))
}
