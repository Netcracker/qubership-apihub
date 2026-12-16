import { useHasPromotableServices } from './ServicesPageBody/CreateSnapshotStep/useHasPromotableServices'
import { useSnapshotBaseline } from './ServicesPageBody/CreateSnapshotStep/useSnapshotBaseline'
import { SERVICES_DISCOVERY_VIEW, useDiscoveryView } from './ServicesPageBody/DiscoverServicesStep/useDiscoveryView'
import { useCreateSnapshotFormData } from './ServicesPageProvider/ServicesPublicationOptionsProvider'
import {
  COMPLETE_STEP_STATUS,
  CREATE_SNAPSHOT_STEP_KEY,
  DISCOVER_SERVICES_STEP_KEY,
  getOpenableSteps,
  PROMOTE_VERSION_STEP_KEY,
  type Step,
  type StepKey,
} from './ServicesPageProvider/servicesSteps'
import { useSteps } from './ServicesPageProvider/ServicesStepsProvider'

/**
 * Whether each step can open, by index. The tabs and "Next" share it: "Next" opens the step after the open one when
 * that step can open.
 */
export function useOpenableSteps(): ReadonlyArray<boolean> {
  const steps = useSteps()
  const discoveryView = useDiscoveryView()
  const hasPromotableServices = useHasPromotableServices()
  const { createSnapshotFormData: { baseline } } = useCreateSnapshotFormData()
  const { problem: snapshotBaselineProblem } = useSnapshotBaseline(baseline)

  const isLeavableByStepKey: Record<StepKey, boolean> = {
    // Create Snapshot lists the discovered services, so a discovery that found none leaves it nothing
    [DISCOVER_SERVICES_STEP_KEY]: discoveryView === SERVICES_DISCOVERY_VIEW,
    // Promote Version lists only the published services that have a baseline package, and a baseline version with
    // errors in the fields of Create Snapshot blocks it
    [CREATE_SNAPSHOT_STEP_KEY]: hasPromotableServices && !snapshotBaselineProblem.isBlocking,
    [PROMOTE_VERSION_STEP_KEY]: false,
  }
  const isLeavable = ({ key, status }: Step): boolean => status === COMPLETE_STEP_STATUS && isLeavableByStepKey[key]

  return getOpenableSteps(steps, isLeavable)
}
