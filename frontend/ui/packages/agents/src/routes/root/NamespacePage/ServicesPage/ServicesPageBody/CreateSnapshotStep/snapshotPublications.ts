import { isEmpty, isNotEmpty } from '@netcracker/qubership-apihub-ui-shared/utils/arrays'
import {
  COMPLETE_PUBLISH_STATUS,
  type PublishDetails,
  RUNNING_PUBLISH_STATUS,
} from '@netcracker/qubership-apihub-ui-shared/utils/packages-builder'

import type { PublishConfig, ServiceConfig } from '@agents/entities/publish-config'
import { EMPTY_PUBLISH_DETAILS } from '@agents/entities/publish-details'
import type { Service } from '@agents/entities/services'
import type { SnapshotPublication } from '../../ServicesPageProvider/ServicesPublicationOptionsProvider'
import {
  COMPLETE_STEP_STATUS,
  ERROR_STEP_STATUS,
  NONE_STEP_STATUS,
  RUNNING_STEP_STATUS,
  type StepStatus,
} from '../../ServicesPageProvider/servicesSteps'
import { getCombinedPublishStatus, getPublishIds } from '../useAllPublicationDetails'

type CreateSnapshotStepState = Readonly<{
  snapshotPublications: ReadonlyArray<SnapshotPublication>
  allPublishDetails: ReadonlyArray<PublishDetails>
  isCreating: boolean
  isCreationFailed: boolean
}>

export function getSnapshotServiceConfigs(
  snapshotPublications: ReadonlyArray<SnapshotPublication>,
): ReadonlyArray<ServiceConfig> {
  return snapshotPublications.flatMap(({ config }) => config.serviceConfigs)
}

/** Returns the services that went into no snapshot; a service whose publication failed stays in its snapshot. */
export function getServicesOutsideSnapshots(
  services: ReadonlyArray<Service>,
  snapshotPublications: ReadonlyArray<SnapshotPublication>,
): ReadonlyArray<Service> {
  const snapshotServiceKeys = new Set(
    getSnapshotServiceConfigs(snapshotPublications).map(({ serviceId }) => serviceId),
  )
  return services.filter(({ key }) => !snapshotServiceKeys.has(key))
}

/** Returns the publication of a service, empty until the poll lists it. */
export function getServicePublishDetails(
  allPublishDetails: ReadonlyArray<PublishDetails>,
  { publishId }: ServiceConfig,
): PublishDetails {
  return allPublishDetails.find(details => details.publishId === publishId) ?? EMPTY_PUBLISH_DETAILS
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

/**
 * Returns the status of Create Snapshot: running while a create request runs, failed while the last create request
 * failed, and otherwise the status of the publications of its snapshots.
 */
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

/**
 * Returns the status of a step from the configs of its publications: none without a config, running while one of
 * them publishes, complete once a service of any of them was published, and failed otherwise.
 */
export function getPublicationsStepStatus(
  configs: ReadonlyArray<PublishConfig>,
  allPublishDetails: ReadonlyArray<PublishDetails>,
): StepStatus {
  if (isEmpty(configs)) {
    return NONE_STEP_STATUS
  }
  const isPublishing = configs.some(
    config => getCombinedPublishStatus(allPublishDetails, getPublishIds(config)) === RUNNING_PUBLISH_STATUS,
  )
  if (isPublishing) {
    return RUNNING_STEP_STATUS
  }
  return isNotEmpty(getPublishedServiceConfigs(configs, allPublishDetails))
    ? COMPLETE_STEP_STATUS
    : ERROR_STEP_STATUS
}

/** Whether a service of the snapshot was published, so the snapshot was created with it. */
export function isSnapshotCreated(
  snapshotPublication: SnapshotPublication,
  allPublishDetails: ReadonlyArray<PublishDetails>,
): boolean {
  return isNotEmpty(getPublishedServiceConfigs([snapshotPublication.config], allPublishDetails))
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

export function getPublishedServiceConfigs(
  configs: ReadonlyArray<PublishConfig>,
  allPublishDetails: ReadonlyArray<PublishDetails>,
): ReadonlyArray<ServiceConfig> {
  return configs
    .flatMap(({ serviceConfigs }) => serviceConfigs)
    .filter(serviceConfig =>
      getServicePublishDetails(allPublishDetails, serviceConfig).status === COMPLETE_PUBLISH_STATUS,
    )
}
