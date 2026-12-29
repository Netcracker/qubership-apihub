import { isEmpty, isNotEmpty } from '@netcracker/qubership-apihub-ui-shared/utils/arrays'
import {
  COMPLETE_PUBLISH_STATUS,
  ERROR_PUBLISH_STATUS,
  NONE_PUBLISH_STATUS,
  type PublishDetails,
  type PublishStatus,
  RUNNING_PUBLISH_STATUS,
} from '@netcracker/qubership-apihub-ui-shared/utils/packages-builder'

import type { PublishKey } from '@agents/entities/keys'
import type { PublishConfig, ServiceConfig } from '@agents/entities/publish-config'
import { EMPTY_PUBLISH_DETAILS } from '@agents/entities/publish-details'
import {
  COMPLETE_STEP_STATUS,
  ERROR_STEP_STATUS,
  NONE_STEP_STATUS,
  RUNNING_STEP_STATUS,
  type StepStatus,
} from '../ServicesPageProvider/servicesSteps'

export const FINAL_PUBLISH_STATUSES: ReadonlyArray<PublishStatus> = [COMPLETE_PUBLISH_STATUS, ERROR_PUBLISH_STATUS]

/** Returns the publication of a service, empty until the poll lists it. */
export function getServicePublishDetails(
  allPublishDetails: ReadonlyArray<PublishDetails>,
  { publishId }: ServiceConfig,
): PublishDetails {
  return allPublishDetails.find(details => details.publishId === publishId) ?? EMPTY_PUBLISH_DETAILS
}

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

export function getPublishIds({ serviceConfigs, snapshotConfig }: PublishConfig): PublishKey[] {
  const publishIds = serviceConfigs.map(({ publishId }) => publishId)
  const snapshotPublishId = snapshotConfig?.publishId

  return snapshotPublishId ? [...publishIds, snapshotPublishId] : publishIds
}

/**
 * The status of the publications of a config: `none` without a publication, `complete` when every publication
 * completed, `error` when every one ended and one failed, and `running` otherwise. A publication that the response
 * lacks counts as `none`, so a started config is `running` before its first status arrives.
 */
export function getCombinedPublishStatus(
  allPublishDetails: ReadonlyArray<PublishDetails>,
  publishIds: ReadonlyArray<PublishKey>,
): PublishStatus {
  if (isEmpty(publishIds)) {
    return NONE_PUBLISH_STATUS
  }
  const statuses = publishIds.map(publishId =>
    allPublishDetails.find(details => details.publishId === publishId)?.status ?? NONE_PUBLISH_STATUS,
  )
  if (statuses.every(status => status === COMPLETE_PUBLISH_STATUS)) {
    return COMPLETE_PUBLISH_STATUS
  }
  if (statuses.every(status => FINAL_PUBLISH_STATUSES.includes(status))) {
    return ERROR_PUBLISH_STATUS
  }
  return RUNNING_PUBLISH_STATUS
}
