import { type FC, memo } from 'react'

import type { ServiceConfig } from '@agents/entities/publish-config'
import { useServicePublishDetails } from './useServicePublishDetails'

type ServiceBuildProps = {
  serviceConfig: ServiceConfig
  builderId: string
}

/**
 * Builds a service of a snapshot or of a promoted version in the browser; the outcome reaches the sections through
 * the statuses poll.
 */
export const ServiceBuild: FC<ServiceBuildProps> = memo<ServiceBuildProps>(({ serviceConfig, builderId }) => {
  useServicePublishDetails({ serviceConfig, builderId })
  return null
})

ServiceBuild.displayName = 'ServiceBuild'
