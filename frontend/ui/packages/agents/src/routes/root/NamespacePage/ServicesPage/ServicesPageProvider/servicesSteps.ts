export const DISCOVER_SERVICES_STEP_KEY = 'discover-services'
export const CREATE_SNAPSHOT_STEP_KEY = 'create-snapshot'
export const PROMOTE_VERSION_STEP_KEY = 'promote-version'

export type StepKey =
  | typeof DISCOVER_SERVICES_STEP_KEY
  | typeof CREATE_SNAPSHOT_STEP_KEY
  | typeof PROMOTE_VERSION_STEP_KEY

export const NONE_STEP_STATUS = 'none'
export const RUNNING_STEP_STATUS = 'running'
export const COMPLETE_STEP_STATUS = 'complete'
export const ERROR_STEP_STATUS = 'error'

export type StepStatus =
  | typeof NONE_STEP_STATUS
  | typeof RUNNING_STEP_STATUS
  | typeof COMPLETE_STEP_STATUS
  | typeof ERROR_STEP_STATUS

export type Step = Readonly<{
  key: StepKey
  index: number
  name: string
  tooltip: string
  status: StepStatus
  active: boolean
  /** Succeeded and not the open step: its tab shows a check mark. */
  completed: boolean
}>

const STEP_DEFINITIONS: ReadonlyArray<Pick<Step, 'key' | 'name' | 'tooltip'>> = [
  {
    key: DISCOVER_SERVICES_STEP_KEY,
    name: 'Discover Services',
    tooltip:
      'Find services and API documents in the selected cloud and namespace. Review how they are grouped before you continue.',
  },
  {
    key: CREATE_SNAPSHOT_STEP_KEY,
    name: 'Create Snapshot',
    tooltip:
      'Publish the selected services as a draft snapshot to the target workspace. Choose snapshot and baseline versions and select which services to include.',
  },
  {
    key: PROMOTE_VERSION_STEP_KEY,
    name: 'Promote Version',
    tooltip: 'Promote selected services to APIHUB. The version you enter must match each service\'s version pattern.',
  },
]

export function toSteps(
  activeStepKey: StepKey,
  statusByStepKey: Readonly<Record<StepKey, StepStatus>>,
): ReadonlyArray<Step> {
  return STEP_DEFINITIONS.map(({ key, name, tooltip }, index) => {
    const status = statusByStepKey[key]
    const active = key === activeStepKey
    return {
      key: key,
      index: index,
      name: name,
      tooltip: tooltip,
      status: status,
      active: active,
      completed: status === COMPLETE_STEP_STATUS && !active,
    }
  })
}

/**
 * Whether each step can open, from its tab or from "Next": the open step always, the first step always, and a later
 * step when the step before it can open and can be left for it, as `isLeavable` decides.
 */
export function getOpenableSteps(
  steps: ReadonlyArray<Step>,
  isLeavable: (step: Step) => boolean,
): ReadonlyArray<boolean> {
  return steps.reduce<ReadonlyArray<boolean>>(
    (openable, step, index) => [
      ...openable,
      step.active || index === 0 || (openable[index - 1] && isLeavable(steps[index - 1])),
    ],
    [],
  )
}
