import {
  createContext,
  type Dispatch,
  type FC,
  memo,
  type PropsWithChildren,
  type SetStateAction,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react'

import { useCreateSnapshotStepStatus } from '../ServicesPageBody/CreateSnapshotStep/useCreateSnapshotStepStatus'
import { usePromoteVersionStepStatus } from '../ServicesPageBody/PromoteVersionStep/usePromoteVersionStepStatus'
import { useSnapshotPublications } from './ServicesPublicationOptionsProvider'
import {
  CREATE_SNAPSHOT_STEP_KEY,
  DISCOVER_SERVICES_STEP_KEY,
  INITIAL_STEPS_STATE,
  PROMOTE_VERSION_STEP_KEY,
  type Step,
  type StepKey,
  type StepsState,
  type StepStatus,
  toSteps,
  withStepOpened,
  withStepsResetAfter,
  withStepStatus,
} from './servicesSteps'

type OpenStep = (key: StepKey) => void
type SetStepStatus = (key: StepKey, status: StepStatus) => void
type StartStepsOver = () => void

export const ServicesStepsProvider: FC<PropsWithChildren> = memo(({ children }) => {
  const [state, setState] = useState<StepsState>(INITIAL_STEPS_STATE)

  return (
    <StepsStateContext.Provider value={state}>
      <SetStepsStateContext.Provider value={setState}>
        {children}
      </SetStepsStateContext.Provider>
    </StepsStateContext.Provider>
  )
})

const StepsStateContext = createContext<StepsState>()
const SetStepsStateContext = createContext<Dispatch<SetStateAction<StepsState>>>()

export function useSteps(): ReadonlyArray<Step> {
  const state = useContext(StepsStateContext)
  // The statuses of Create Snapshot and Promote Version come from their queries, so the tabs show them whichever step
  // is open
  const createSnapshotStepStatus = useCreateSnapshotStepStatus()
  const promoteVersionStepStatus = usePromoteVersionStepStatus()
  return useMemo(
    () => toSteps(withStepStatus(
      withStepStatus(state, CREATE_SNAPSHOT_STEP_KEY, createSnapshotStepStatus),
      PROMOTE_VERSION_STEP_KEY,
      promoteVersionStepStatus,
    )),
    [createSnapshotStepStatus, promoteVersionStepStatus, state],
  )
}

export function useActiveStep(): Step {
  const steps = useSteps()
  const { activeStepIndex } = useContext(StepsStateContext)
  return steps[activeStepIndex]
}

export function useOpenStep(): OpenStep {
  const setState = useContext(SetStepsStateContext)
  return useCallback<OpenStep>(key => setState(state => withStepOpened(state, key)), [setState])
}

export function useStartStepsOver(): StartStepsOver {
  const { resetSnapshotPublications } = useSnapshotPublications()
  const setState = useContext(SetStepsStateContext)
  return useCallback<StartStepsOver>(() => {
    resetSnapshotPublications()
    setState(state => withStepsResetAfter(state, DISCOVER_SERVICES_STEP_KEY))
  }, [resetSnapshotPublications, setState])
}

export function useSetStepStatus(): SetStepStatus {
  const setState = useContext(SetStepsStateContext)
  return useCallback<SetStepStatus>(
    (key, status) => setState(state => withStepStatus(state, key, status)),
    [setState],
  )
}
