import {
  BACKWARD_COMPATIBLE_BWC_STATUS,
  BACKWARD_INCOMPATIBLE_BWC_STATUS,
  type BwcStatus,
} from './PromoteVersionStep/servicesToPromote'

export const BASELINE_VERSION_NOT_FOUND_MESSAGE = 'Baseline version not found'
export const BACKWARD_COMPATIBLE_MESSAGE = 'Backward compatible'
export const BACKWARD_INCOMPATIBLE_MESSAGE = 'Backward incompatible'
export const COMPARISON_INCOMPLETE_MESSAGE = 'Comparison incomplete'

export const BWC_STATUS_MESSAGES: Readonly<Record<BwcStatus, string>> = {
  [BACKWARD_COMPATIBLE_BWC_STATUS]: BACKWARD_COMPATIBLE_MESSAGE,
  [BACKWARD_INCOMPATIBLE_BWC_STATUS]: BACKWARD_INCOMPATIBLE_MESSAGE,
}

export const CHECK_AGENT_ACCESS_LINE =
  'Check that the agent is available in the selected cloud and namespace and that you have access to the workspace, then try again.'
