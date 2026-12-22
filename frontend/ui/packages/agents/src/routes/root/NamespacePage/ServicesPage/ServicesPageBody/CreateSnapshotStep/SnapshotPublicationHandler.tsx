import { type FC, memo } from 'react'

import type { PublishDetails } from '@netcracker/qubership-apihub-ui-shared/utils/packages-builder'

import { useShowWarningNotification } from '../../../../BasePage/NotificationHandler'
import { useResetSnapshotPublicationInfo } from '../../../useSnapshotPublicationInfo'
import { useInvalidateSnapshots } from '../../../useSnapshots'
import { useSnapshotPublications } from '../../ServicesPageProvider/ServicesPublicationOptionsProvider'
import { useSnapshotPublicationDetails } from '../useAllPublicationDetails'
import { getSnapshotPublicationWarning } from './snapshotPublications'

export const SnapshotPublicationHandler: FC = memo(() => {
  const { snapshotPublications } = useSnapshotPublications()
  const invalidateSnapshots = useInvalidateSnapshots()
  const resetSnapshotPublicationInfo = useResetSnapshotPublicationInfo()
  const showWarningNotification = useShowWarningNotification()

  const handlePublicationsFinal = (allPublishDetails: ReadonlyArray<PublishDetails>): void => {
    invalidateSnapshots()
    // Create Snapshot stays disabled while a publication runs, so the poll ends with the publications of the last
    // snapshot
    const lastSnapshotPublication = snapshotPublications.at(-1)
    if (!lastSnapshotPublication) {
      return
    }
    resetSnapshotPublicationInfo(lastSnapshotPublication.name)
    const warning = getSnapshotPublicationWarning(lastSnapshotPublication, allPublishDetails)
    if (warning) {
      showWarningNotification({ title: warning })
    }
  }
  useSnapshotPublicationDetails(snapshotPublications, handlePublicationsFinal)

  return null
})

SnapshotPublicationHandler.displayName = 'SnapshotPublicationHandler'
