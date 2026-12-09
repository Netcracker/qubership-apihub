import { type FC, memo } from 'react'

import type { PublishDetails } from '@netcracker/qubership-apihub-ui-shared/utils/packages-builder'

import { useShowSuccessNotification, useShowWarningNotification } from '../../../../BasePage/NotificationHandler'
import { usePromotedVersions } from '../../ServicesPageProvider/ServicesPublicationOptionsProvider'
import { usePromotedVersionPublicationDetails } from '../useAllPublicationDetails'
import { useServiceBuilds } from '../useServiceBuilds'
import { isEveryServicePublished } from './servicesToPromote'

const VERSION_PROMOTED_TITLE = 'Version promotion was successful'
const NOT_ALL_SERVICES_PROMOTED_TITLE = 'Not all services have been successfully promoted'

/**
 * Publishes the services of the promoted versions as `SnapshotPublisher` publishes the snapshots, and reports whether
 * every service selected for the last promotion was published.
 */
export const PromotionPublisher: FC = memo(() => {
  const { promotedVersions } = usePromotedVersions()
  const showSuccessNotification = useShowSuccessNotification()
  const showWarningNotification = useShowWarningNotification()

  const handlePublicationsFinal = (allPublishDetails: ReadonlyArray<PublishDetails>): void => {
    // Promote Version stays disabled while a publication runs, so the poll ends with the publications of the last
    // promoted version
    const lastPromotedVersion = promotedVersions.at(-1)
    if (!lastPromotedVersion) {
      return
    }
    if (isEveryServicePublished(lastPromotedVersion, allPublishDetails)) {
      showSuccessNotification({ title: VERSION_PROMOTED_TITLE })
    } else {
      showWarningNotification({ title: NOT_ALL_SERVICES_PROMOTED_TITLE })
    }
  }
  // The only observer of the poll that passes the callback, since React Query calls it for each observer that does
  usePromotedVersionPublicationDetails(promotedVersions, handlePublicationsFinal)
  useServiceBuilds(promotedVersions.flatMap(({ configs }) => configs))

  return null
})

PromotionPublisher.displayName = 'PromotionPublisher'
