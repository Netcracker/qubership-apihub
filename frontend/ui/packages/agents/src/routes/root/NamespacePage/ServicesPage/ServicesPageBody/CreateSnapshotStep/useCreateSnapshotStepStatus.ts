import { useSnapshotPublications } from '../../ServicesPageProvider/ServicesPublicationOptionsProvider'
import { RUNNING_STEP_STATUS, type StepStatus } from '../../ServicesPageProvider/servicesSteps'
import { useSnapshotPublicationDetails } from '../useAllPublicationDetails'
import { getCreateSnapshotStepStatus } from './snapshotPublications'
import { useIsCreatingSnapshot } from './useCreateSnapshot'

export function useCreateSnapshotStepStatus(): StepStatus {
  const { snapshotPublications, isSnapshotCreationFailed } = useSnapshotPublications()
  const allPublishDetails = useSnapshotPublicationDetails(snapshotPublications)
  const isCreating = useIsCreatingSnapshot()

  return getCreateSnapshotStepStatus({
    snapshotPublications: snapshotPublications,
    allPublishDetails: allPublishDetails,
    isCreating: isCreating,
    isCreationFailed: isSnapshotCreationFailed,
  })
}

export function useIsCreateSnapshotStepRunning(): boolean {
  return useCreateSnapshotStepStatus() === RUNNING_STEP_STATUS
}
