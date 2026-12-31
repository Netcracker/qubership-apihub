import { useServices } from '../../../useServices'
import { ERROR_STEP_STATUS, RUNNING_STEP_STATUS, type StepStatus } from '../../ServicesPageProvider/servicesSteps'
import { useIsStartingDiscovery } from './useRunDiscovery'

export function useDiscoverServicesStepStatus(): StepStatus {
  const [{ status }, , isError] = useServices()
  const isStarting = useIsStartingDiscovery()

  // The start request counts as the run, so the tab spins and the buttons stay disabled from the click on
  if (isStarting) {
    return RUNNING_STEP_STATUS
  }
  // A failed services request shows "Discovery failed", so the tab of the step shows "Failed" with it
  return isError ? ERROR_STEP_STATUS : status
}

export function useIsDiscoverServicesStepRunning(): boolean {
  return useDiscoverServicesStepStatus() === RUNNING_STEP_STATUS
}
