import { type FC, memo } from 'react'

import { WarningIndicator } from '@netcracker/qubership-apihub-ui-shared/components/WarningIndicator'

import type { Service } from '@agents/entities/services'
import {
  getServiceLabelWarning,
  MISSING_API_DOCUMENTS_LABEL_WARNING,
  type ServiceLabelWarning,
  UNEXPECTED_API_DOCUMENTS_LABEL_WARNING,
} from './serviceLabelWarnings'

type ServiceLabelWarningIndicatorProps = {
  service: Service
}

const SERVICE_LABEL_WARNING_TO_TOOLTIP_MAP: Record<ServiceLabelWarning, string> = {
  [MISSING_API_DOCUMENTS_LABEL_WARNING]:
    'A service label indicates that API documents are required for this service, but discovery did not find any. This service cannot be selected until API documents are available in the namespace.',
  [UNEXPECTED_API_DOCUMENTS_LABEL_WARNING]:
    'A service label indicates API documents are not expected, but discovery found documents. Align labels with the actual service or update discovery configuration.',
}

export const ServiceLabelWarningIndicator: FC<ServiceLabelWarningIndicatorProps> = memo<
  ServiceLabelWarningIndicatorProps
>(({ service }) => {
  const warning = getServiceLabelWarning(service)
  if (warning === undefined) {
    return null
  }

  return (
    <WarningIndicator
      tooltip={SERVICE_LABEL_WARNING_TO_TOOLTIP_MAP[warning]}
      fontSize="extra-small"
      data-testid="ServiceLabelWarningIndicator"
    />
  )
})

ServiceLabelWarningIndicator.displayName = 'ServiceLabelWarningIndicator'
