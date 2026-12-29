import { usePromotedVersions } from '../../ServicesPageProvider/PromoteVersionStateProvider'
import { RUNNING_STEP_STATUS, type StepStatus } from '../../ServicesPageProvider/servicesSteps'
import { usePromotedVersionPublicationDetails } from '../useAllPublicationDetails'
import { getPromoteVersionStepStatus } from './promotedVersions'
import { useIsPromotingVersion } from './usePromoteVersion'

export function usePromoteVersionStepStatus(): StepStatus {
  const { promotedVersions, isPromotionFailed } = usePromotedVersions()
  const allPublishDetails = usePromotedVersionPublicationDetails(promotedVersions)
  const isPromoting = useIsPromotingVersion()

  return getPromoteVersionStepStatus({
    promotedVersions: promotedVersions,
    allPublishDetails: allPublishDetails,
    isPromoting: isPromoting,
    isPromotionFailed: isPromotionFailed,
  })
}

export function useIsPromoteVersionStepRunning(): boolean {
  return usePromoteVersionStepStatus() === RUNNING_STEP_STATUS
}
