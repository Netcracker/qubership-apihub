import {
  COMPLETE_STEP_STATUS,
  CREATE_SNAPSHOT_STEP_KEY,
  DISCOVER_SERVICES_STEP_KEY,
  getOpenableSteps,
  NONE_STEP_STATUS,
  PROMOTE_VERSION_STEP_KEY,
  RUNNING_STEP_STATUS,
  type Step,
  type StepKey,
  type StepStatus,
  toSteps,
} from './servicesSteps'

const NOT_RUN: Record<StepKey, StepStatus> = {
  [DISCOVER_SERVICES_STEP_KEY]: NONE_STEP_STATUS,
  [CREATE_SNAPSHOT_STEP_KEY]: NONE_STEP_STATUS,
  [PROMOTE_VERSION_STEP_KEY]: NONE_STEP_STATUS,
}

const SUCCEEDED: Record<StepKey, StepStatus> = {
  [DISCOVER_SERVICES_STEP_KEY]: COMPLETE_STEP_STATUS,
  [CREATE_SNAPSHOT_STEP_KEY]: COMPLETE_STEP_STATUS,
  [PROMOTE_VERSION_STEP_KEY]: COMPLETE_STEP_STATUS,
}

const isSucceeded = ({ status }: Step): boolean => status === COMPLETE_STEP_STATUS

describe('servicesSteps', () => {
  test('opens only the first step at the start', () => {
    expect(getOpenableSteps(toSteps(DISCOVER_SERVICES_STEP_KEY, NOT_RUN), isSucceeded)).toEqual([true, false, false])
  })

  test('keeps the later steps openable when an earlier step opens', () => {
    expect(getOpenableSteps(toSteps(DISCOVER_SERVICES_STEP_KEY, SUCCEEDED), isSucceeded)).toEqual([true, true, true])
  })

  test('opens no step after a step that cannot be left', () => {
    const steps = toSteps(CREATE_SNAPSHOT_STEP_KEY, SUCCEEDED)
    const isLeavable = (step: Step): boolean => isSucceeded(step) && step.key !== CREATE_SNAPSHOT_STEP_KEY

    expect(getOpenableSteps(steps, isLeavable)).toEqual([true, true, false])
  })

  test('keeps the open step openable when a step before it cannot be left', () => {
    const steps = toSteps(PROMOTE_VERSION_STEP_KEY, {
      ...SUCCEEDED,
      [DISCOVER_SERVICES_STEP_KEY]: RUNNING_STEP_STATUS,
    })

    expect(getOpenableSteps(steps, isSucceeded)).toEqual([true, false, true])
  })

  test('shows a check mark on a succeeded step that is not open, and the number on the open step', () => {
    expect(toSteps(CREATE_SNAPSHOT_STEP_KEY, { ...SUCCEEDED, [PROMOTE_VERSION_STEP_KEY]: NONE_STEP_STATUS })
      .map(({ completed }) => completed)).toEqual([true, false, false])
    expect(toSteps(DISCOVER_SERVICES_STEP_KEY, SUCCEEDED).map(({ completed }) => completed)).toEqual([false, true, true])
  })
})
