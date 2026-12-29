import { BaselinePackageTableCell } from '../BaselinePackageTableCell'
import { PublicationStatusIndicator } from '../PublicationStatusIndicator'
import { ServiceOrDocumentationTableCell } from '../ServiceOrDocumentationTableCell'
import type { ServiceRow } from './serviceRows'
import type { ServiceTableColumn } from './ServiceTable'

const SERVICE_OR_DOCUMENTATION_COLUMN_ID = 'service-or-documentation'
const BASELINE_PACKAGE_COLUMN_ID = 'baseline-package'
const PUBLISH_STATUS_COLUMN_ID = 'publish-status'

export const SERVICE_OR_DOCUMENTATION_COLUMN: ServiceTableColumn<ServiceRow> = {
  id: SERVICE_OR_DOCUMENTATION_COLUMN_ID,
  header: 'Service / Documentation',
  cell: row => <ServiceOrDocumentationTableCell value={row} />,
}

export const BASELINE_PACKAGE_COLUMN: ServiceTableColumn<ServiceRow> = {
  id: BASELINE_PACKAGE_COLUMN_ID,
  header: 'Baseline Package',
  cell: row => <BaselinePackageTableCell value={row} />,
}

export const PUBLISH_STATUS_COLUMN: ServiceTableColumn<ServiceRow> = {
  id: PUBLISH_STATUS_COLUMN_ID,
  header: 'Publication Status',
  // A document row has no publication of its own
  cell: ({ original: { publishDetails } }) =>
    publishDetails && <PublicationStatusIndicator publishDetails={publishDetails} />,
}
