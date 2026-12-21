import { usePromotedVersions } from '../../ServicesPageProvider/ServicesPublicationOptionsProvider'
import { ERROR_STEP_STATUS, RUNNING_STEP_STATUS, type StepStatus } from '../../ServicesPageProvider/servicesSteps'
import { getPublicationsStepStatus } from '../CreateSnapshotStep/snapshotPublications'
import { usePromotedVersionPublicationDetails } from '../useAllPublicationDetails'
import { useIsPromotingVersion } from './usePromoteVersion'

export function usePromoteVersionStepStatus(): StepStatus {
  const { promotedVersions, isPromotionFailed } = usePromotedVersions()
  const allPublishDetails = usePromotedVersionPublicationDetails(promotedVersions)
  const isPromoting = useIsPromotingVersion()

  // The promote requests count as the run, so the tab spins and the controls stay disabled from the click on
  if (isPromoting) {
    return RUNNING_STEP_STATUS
  }
  if (isPromotionFailed) {
    return ERROR_STEP_STATUS
  }
  return getPublicationsStepStatus(promotedVersions.flatMap(({ configs }) => configs), allPublishDetails)
}

export function useIsPromoteVersionStepRunning(): boolean {
  return usePromoteVersionStepStatus() === RUNNING_STEP_STATUS
}
