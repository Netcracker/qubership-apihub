import { Button } from '@mui/material'
import { type FC, memo, type ReactElement, useCallback } from 'react'

import { TryAgainButton } from '@netcracker/qubership-apihub-ui-shared/components/Buttons/TryAgainButton'
import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { FAILED_PLACEHOLDER_VARIANT, Placeholder } from '@netcracker/qubership-apihub-ui-shared/components/Placeholder'

import { useShowErrorNotification } from '../../../../BasePage/NotificationHandler'
import { useServices } from '../../../useServices'
import { useSetDiscoveryStartView } from '../../ServicesPageProvider/DiscoveryStartViewProvider'
import { useStartStepsOver } from '../../ServicesPageProvider/ServicesStepsProvider'
import { useIsCreateSnapshotStepRunning } from '../CreateSnapshotStep/useCreateSnapshotStepStatus'
import { useIsPromoteVersionStepRunning } from '../PromoteVersionStep/usePromoteVersionStepStatus'
import { DiscoveredServices } from './DiscoveredServices'
import { useIsDiscoverServicesStepRunning } from './useDiscoverServicesStepStatus'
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

const DISCOVERY_FAILED_MESSAGE =
  'The agent could not complete discovery.\n' +
  'Check that the agent is running in the selected cluster and try again.'
const NO_SERVICES_FOUND_MESSAGE =
  'Discovery did not find any services in the selected cloud and namespace.\n' +
  'Verify cloud and namespace, then run discovery again.'

export const DiscoverServicesStep: FC = memo((): ReactElement => {
  const [{ services }] = useServices()
  const view = useDiscoveryView()
  const startDiscovery = useStartDiscovery(view)
  const isDiscoveryRunning = useIsDiscoverServicesStepRunning()
  const isCreateSnapshotStepRunning = useIsCreateSnapshotStepRunning()
  const isPromoteVersionStepRunning = useIsPromoteVersionStepRunning()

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
          message={DISCOVERY_FAILED_MESSAGE}
          action={retryDiscoveryButton}
          data-testid="DiscoveryFailedState"
        />
      )
    case NO_SERVICES_DISCOVERY_VIEW:
      return (
        <Placeholder
          title="No Services Found"
          message={NO_SERVICES_FOUND_MESSAGE}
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

function useStartDiscovery(view: DiscoveryView): StartDiscovery {
  const startStepsOver = useStartStepsOver()
  const setStartView = useSetDiscoveryStartView()
  const showErrorNotification = useShowErrorNotification()
  const runDiscovery = useRunDiscovery({
    // The snapshots and the promotions of the wizard used the services of the previous discovery
    onStarted: startStepsOver,
    // The Agents SPA reports no failed request on its own, so the error of a failed start is shown here
    onFailed: error => showErrorNotification({ message: error.message }),
  })

  return useCallback(() => {
    // The view is saved before the request, since the agent drops the services when the discovery starts
    setStartView(view)
    runDiscovery()
  }, [runDiscovery, setStartView, view])
}
