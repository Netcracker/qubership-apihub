import type { ReactElement } from 'react'

import { CheckCircleIcon } from '@netcracker/qubership-apihub-ui-shared/icons/CheckCircleIcon'
import { ErrorIcon } from '@netcracker/qubership-apihub-ui-shared/icons/ErrorIcon'

import {
  BACKWARD_COMPATIBLE_BWC_STATUS,
  BACKWARD_INCOMPATIBLE_BWC_STATUS,
  type BwcStatus,
} from './PromoteVersionStep/servicesToPromote'

export const BWC_STATUS_ICONS: Readonly<Record<BwcStatus, ReactElement>> = {
  [BACKWARD_COMPATIBLE_BWC_STATUS]: <CheckCircleIcon color="secondary" fontSize="small" />,
  [BACKWARD_INCOMPATIBLE_BWC_STATUS]: <ErrorIcon color="error" fontSize="small" />,
}

export const BWC_STATUS_FILTER_ICONS: Readonly<Record<BwcStatus, ReactElement>> = {
  [BACKWARD_COMPATIBLE_BWC_STATUS]: <CheckCircleIcon color="secondary" fontSize="extra-small" />,
  [BACKWARD_INCOMPATIBLE_BWC_STATUS]: <ErrorIcon color="error" fontSize="extra-small" />,
}
