import type { ServiceKey } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { isEmpty } from '@netcracker/qubership-apihub-ui-shared/utils/arrays'
import {
  ERROR_PUBLISH_STATUS,
  type PublishDetails,
} from '@netcracker/qubership-apihub-ui-shared/utils/packages-builder'

import type { PublishConfig, ServiceConfig } from '@agents/entities/publish-config'
import type { PromotedVersion } from '../../ServicesPageProvider/PromoteVersionStateProvider'
import { ERROR_STEP_STATUS, RUNNING_STEP_STATUS, type StepStatus } from '../../ServicesPageProvider/servicesSteps'
import { getPublicationsStepStatus, getPublishedServiceConfigs, getServicePublishDetails } from '../publications'
import type { ServiceToPromote } from './servicesToPromote'

type PromoteVersionStepState = Readonly<{
  promotedVersions: ReadonlyArray<PromotedVersion>
  allPublishDetails: ReadonlyArray<PublishDetails>
  isPromoting: boolean
  isPromotionFailed: boolean
}>

/**
 * Also returns the services of a promote request that failed and those whose publication failed, which leave their
 * promoted version, unless a later promoted version holds them.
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

export function getLatestServiceConfigs(
  promotedVersions: ReadonlyArray<PromotedVersion>,
): ReadonlyMap<ServiceKey, ServiceConfig> {
  return new Map(
    promotedVersions
      .flatMap(({ configs }) => configs.flatMap(({ serviceConfigs }) => serviceConfigs))
      .map(serviceConfig => [serviceConfig.serviceId, serviceConfig]),
  )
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

function isPublicationFailed(allPublishDetails: ReadonlyArray<PublishDetails>, serviceConfig: ServiceConfig): boolean {
  return getServicePublishDetails(allPublishDetails, serviceConfig).status === ERROR_PUBLISH_STATUS
}
