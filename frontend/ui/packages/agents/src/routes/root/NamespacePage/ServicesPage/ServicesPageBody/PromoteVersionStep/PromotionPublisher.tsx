import { type FC, memo } from 'react'

import type { PublishDetails } from '@netcracker/qubership-apihub-ui-shared/utils/packages-builder'

import { useShowSuccessNotification } from '../../../../BasePage/NotificationHandler'
import { usePromotedVersions } from '../../ServicesPageProvider/ServicesPublicationOptionsProvider'
import { ServiceBuild } from '../ServiceBuild'
import { usePromotedVersionPublicationDetails } from '../useAllPublicationDetails'
import { isEveryServicePublished } from './servicesToPromote'

const VERSION_PROMOTED_TITLE = 'Version promotion was successful'

/**
 * Publishes the services of the promoted versions as `SnapshotPublisher` publishes the snapshots, and reports a
 * promotion whose selected services were all published.
 */
export const PromotionPublisher: FC = memo(() => {
  const { promotedVersions } = usePromotedVersions()
  const showSuccessNotification = useShowSuccessNotification()

  const handlePublicationsFinal = (allPublishDetails: ReadonlyArray<PublishDetails>): void => {
    // Promote Version stays disabled while a publication runs, so the poll ends with the publications of the last
    // promoted version
    const lastPromotedVersion = promotedVersions.at(-1)
    if (lastPromotedVersion && isEveryServicePublished(lastPromotedVersion, allPublishDetails)) {
      showSuccessNotification({ title: VERSION_PROMOTED_TITLE })
    }
  }
  // The only observer of the poll that passes the callback, since React Query calls it for each observer that does
  usePromotedVersionPublicationDetails(promotedVersions, handlePublicationsFinal)

  return (
    <>
      {promotedVersions.flatMap(({ configs }) =>
        configs.flatMap(({ serviceConfigs, builderId }) =>
          serviceConfigs.map(serviceConfig => (
            <ServiceBuild key={serviceConfig.publishId} serviceConfig={serviceConfig} builderId={builderId} />
          )),
        ),
      )}
    </>
  )
})

PromotionPublisher.displayName = 'PromotionPublisher'
