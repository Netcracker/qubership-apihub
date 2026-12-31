import {
  createContext,
  type Dispatch,
  type FC,
  memo,
  type PropsWithChildren,
  type SetStateAction,
  useCallback,
  useContext,
} from 'react'

import { useCreateSnapshotStepStatus } from '../ServicesPageBody/CreateSnapshotStep/useCreateSnapshotStepStatus'
import {
  useDiscoverServicesStepStatus,
} from '../ServicesPageBody/DiscoverServicesStep/useDiscoverServicesStepStatus'
import { usePromoteVersionStepStatus } from '../ServicesPageBody/PromoteVersionStep/usePromoteVersionStepStatus'
import { useSnapshotPublications } from './CreateSnapshotStateProvider'
import {
  CREATE_SNAPSHOT_STEP_KEY,
  DISCOVER_SERVICES_STEP_KEY,
  PROMOTE_VERSION_STEP_KEY,
  type Step,
  type StepKey,
  toSteps,
} from './servicesSteps'
import { useWizardState } from './useWizardState'

type OpenStep = (key: StepKey) => void
type StartStepsOver = () => void

export const ServicesStepsProvider: FC<PropsWithChildren> = memo(({ children }) => {
  const [activeStepKey, setActiveStepKey] = useWizardState<StepKey>(DISCOVER_SERVICES_STEP_KEY)

  return (
    <ActiveStepKeyContext.Provider value={activeStepKey}>
      <SetActiveStepKeyContext.Provider value={setActiveStepKey}>
        {children}
      </SetActiveStepKeyContext.Provider>
    </ActiveStepKeyContext.Provider>
  )
})

ServicesStepsProvider.displayName = 'ServicesStepsProvider'

const ActiveStepKeyContext = createContext<StepKey>()
const SetActiveStepKeyContext = createContext<Dispatch<SetStateAction<StepKey>>>()

export function useActiveStepKey(): StepKey {
  return useContext(ActiveStepKeyContext)
}

export function useSteps(): ReadonlyArray<Step> {
  // The statuses come from the queries and the mutations of the steps, so the tabs show them whichever step is open
  return toSteps(useActiveStepKey(), {
    [DISCOVER_SERVICES_STEP_KEY]: useDiscoverServicesStepStatus(),
    [CREATE_SNAPSHOT_STEP_KEY]: useCreateSnapshotStepStatus(),
    [PROMOTE_VERSION_STEP_KEY]: usePromoteVersionStepStatus(),
  })
}

export function useOpenStep(): OpenStep {
  return useContext(SetActiveStepKeyContext)
}

export function useStartStepsOver(): StartStepsOver {
  const { resetSnapshotPublications } = useSnapshotPublications()
  const openStep = useOpenStep()
  return useCallback<StartStepsOver>(() => {
    resetSnapshotPublications()
    openStep(DISCOVER_SERVICES_STEP_KEY)
  }, [openStep, resetSnapshotPublications])
}
