import { Button } from '@mui/material'
import { type FC, memo, type ReactElement, useCallback, useEffect } from 'react'

import { TryAgainButton } from '@netcracker/qubership-apihub-ui-shared/components/Buttons/TryAgainButton'
import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { FAILED_PLACEHOLDER_VARIANT, Placeholder } from '@netcracker/qubership-apihub-ui-shared/components/Placeholder'
import type { IsError, IsLoading } from '@netcracker/qubership-apihub-ui-shared/utils/aliases'

import { type DiscoveryStatus, ERROR_DISCOVERY_STATUS, RUNNING_DISCOVERY_STATUS } from '@agents/entities/statuses'
import { useShowErrorNotification } from '../../../../BasePage/NotificationHandler'
import { useServices } from '../../../useServices'
import { useSetDiscoveryStartView } from '../../ServicesPageProvider/DiscoveryStartViewProvider'
import { DISCOVER_SERVICES_STEP_KEY } from '../../ServicesPageProvider/servicesSteps'
import { useSetStepStatus, useStartStepsOver } from '../../ServicesPageProvider/ServicesStepsProvider'
import { useIsCreateSnapshotStepRunning } from '../CreateSnapshotStep/useCreateSnapshotStepStatus'
import { useIsPromoteVersionStepRunning } from '../PromoteVersionStep/usePromoteVersionStepStatus'
import { DiscoveredServices } from './DiscoveredServices'
import {
  type DiscoveryView,
  FAILED_DISCOVERY_VIEW,
  LOADING_DISCOVERY_VIEW,
  NO_SERVICES_DISCOVERY_VIEW,
  NOT_RUN_DISCOVERY_VIEW,
  SERVICES_DISCOVERY_VIEW,
  useDiscoveryView,
} from './useDiscoveryView'
import { useRunDiscovery } from './useRunDiscovery'

type StartDiscovery = () => void

export const DiscoverServicesStep: FC = memo((): ReactElement => {
  const [{ status, services }, , isError] = useServices()
  const view = useDiscoveryView()
  const setStepStatus = useSetStepStatus()
  const [startDiscovery, isStarting] = useStartDiscovery(view)
  const isCreateSnapshotStepRunning = useIsCreateSnapshotStepRunning()
  const isPromoteVersionStepRunning = useIsPromoteVersionStepRunning()

  // The start request counts as the run, so the tab spins and the buttons stay disabled from the click on
  const isDiscoveryRunning = isStarting || status === RUNNING_DISCOVERY_STATUS
  const stepStatus = getStepStatus(status, isDiscoveryRunning, isError)
  useEffect(() => setStepStatus(DISCOVER_SERVICES_STEP_KEY, stepStatus), [setStepStatus, stepStatus])

  const retryDiscoveryButton = (
    <TryAgainButton
      disabled={isDiscoveryRunning}
      onClick={startDiscovery}
      data-testid="RetryDiscoveryButton"
    />
  )

  switch (view) {
    case LOADING_DISCOVERY_VIEW:
      return <LoadingIndicator/>
    case NOT_RUN_DISCOVERY_VIEW:
      return (
        <Placeholder
          title="No Services Discovered Yet"
          message="Run discovery to load services and API documents from the selected cluster."
          action={
            <Button
              variant="contained"
              disabled={isDiscoveryRunning}
              onClick={startDiscovery}
              data-testid="RunDiscoveryButton"
            >
              Run Discovery
            </Button>
          }
          data-testid="DiscoveryNotRunState"
        />
      )
    case FAILED_DISCOVERY_VIEW:
      return (
        <Placeholder
          variant={FAILED_PLACEHOLDER_VARIANT}
          title="Discovery failed"
          message={
            <>
              The agent could not complete discovery.
              <br/>
              Check that the agent is running in the selected cluster and try again.
            </>
          }
          action={retryDiscoveryButton}
          data-testid="DiscoveryFailedState"
        />
      )
    case NO_SERVICES_DISCOVERY_VIEW:
      return (
        <Placeholder
          title="No Services Found"
          message={
            <>
              Discovery did not find any services in the selected cloud and namespace.
              <br/>
              Verify cloud and namespace, then run discovery again.
            </>
          }
          action={retryDiscoveryButton}
          data-testid="NoServicesFoundState"
        />
      )
    case SERVICES_DISCOVERY_VIEW:
      return (
        <DiscoveredServices
          services={services}
          // A new discovery clears the snapshots and the promotions of the wizard, so it waits until Create Snapshot
          // and Promote Version stop running: the outcome of a running publication would show nowhere, and a request
          // answered later would add its section to the new discovery
          isRestartDiscoveryDisabled={isDiscoveryRunning || isCreateSnapshotStepRunning || isPromoteVersionStepRunning}
          onRestartDiscovery={startDiscovery}
        />
      )
  }
})

DiscoverServicesStep.displayName = 'DiscoverServicesStep'

function useStartDiscovery(view: DiscoveryView): [StartDiscovery, IsLoading] {
  const startStepsOver = useStartStepsOver()
  const setStartView = useSetDiscoveryStartView()
  const showErrorNotification = useShowErrorNotification()
  // The Agents SPA reports no failed request on its own, so the error of a failed start is shown here
  const [runDiscovery, isStarting] = useRunDiscovery(error => showErrorNotification({ message: error.message }))

  const startDiscovery = useCallback(() => {
    // The snapshots and the promotions of the wizard used the services of the previous discovery
    startStepsOver()
    setStartView(view)
    runDiscovery()
  }, [runDiscovery, setStartView, startStepsOver, view])

  return [startDiscovery, isStarting]
}

function getStepStatus(status: DiscoveryStatus, isDiscoveryRunning: boolean, isError: IsError): DiscoveryStatus {
  if (isDiscoveryRunning) {
    return RUNNING_DISCOVERY_STATUS
  }
  // A failed services request shows "Discovery failed", so the tab of the step shows "Failed" with it
  return isError ? ERROR_DISCOVERY_STATUS : status
}
