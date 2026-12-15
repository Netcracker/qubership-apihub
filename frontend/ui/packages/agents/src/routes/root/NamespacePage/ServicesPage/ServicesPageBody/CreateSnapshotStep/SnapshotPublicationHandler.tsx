import { type FC, memo } from 'react'

import type { PublishDetails } from '@netcracker/qubership-apihub-ui-shared/utils/packages-builder'

import { useShowSuccessNotification } from '../../../../BasePage/NotificationHandler'
import { useInvalidateSnapshotPublicationInfo } from '../../../useSnapshotPublicationInfo'
import { useInvalidateSnapshots } from '../../../useSnapshots'
import { useSnapshotPublications } from '../../ServicesPageProvider/ServicesPublicationOptionsProvider'
import { useSnapshotPublicationDetails } from '../useAllPublicationDetails'
import { isSnapshotCreated } from './snapshotPublications'

const SNAPSHOT_CREATED_TITLE = 'A Snapshot was created'

export const SnapshotPublicationHandler: FC = memo(() => {
  const { snapshotPublications } = useSnapshotPublications()
  const invalidateSnapshots = useInvalidateSnapshots()
  const invalidateSnapshotPublicationInfo = useInvalidateSnapshotPublicationInfo()
  const showSuccessNotification = useShowSuccessNotification()

  const handlePublicationsFinal = (allPublishDetails: ReadonlyArray<PublishDetails>): void => {
    invalidateSnapshots()
    snapshotPublications.forEach(({ name }) => invalidateSnapshotPublicationInfo({ snapshotPublicationName: name }))
    // Create Snapshot stays disabled while a publication runs, so the poll ends with the publications of the last
    // snapshot
    const lastSnapshotPublication = snapshotPublications.at(-1)
    if (lastSnapshotPublication && isSnapshotCreated(lastSnapshotPublication, allPublishDetails)) {
      showSuccessNotification({ title: SNAPSHOT_CREATED_TITLE })
    }
  }
  useSnapshotPublicationDetails(snapshotPublications, handlePublicationsFinal)

  return null
})

SnapshotPublicationHandler.displayName = 'SnapshotPublicationHandler'
