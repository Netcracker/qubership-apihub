import type { Row } from '@tanstack/react-table'
import type { FC } from 'react'

import type { TestableProps } from '@netcracker/qubership-apihub-ui-shared/components/Testable'

import { PublicationActionTableCell } from './PublicationActionTableCell'
import type { ServiceRow } from './ServiceSections/serviceRows'
import { ViewDocumentDetailsTableCell } from './ViewDocumentDetailsTableCell'
import { ViewPackageTableCell } from './ViewPackageTableCell'

type ServiceLinkTableCellProps = TestableProps & {
  value: Row<ServiceRow>
  versionLinkLabel: string
}

/**
 * The link at the end of a row: a document links to its notifications, a service with a publication to the published
 * version or to the text of its failure, and any other service to its baseline package.
 */
export const ServiceLinkTableCell: FC<ServiceLinkTableCellProps> = ({
  value,
  versionLinkLabel,
  'data-testid': dataTestId,
}) => {
  const { spec, serviceConfig, publishDetails } = value.original
  if (spec) {
    return <ViewDocumentDetailsTableCell value={value} />
  }
  if (serviceConfig && publishDetails) {
    return (
      <PublicationActionTableCell
        serviceConfig={serviceConfig}
        publishDetails={publishDetails}
        versionLinkLabel={versionLinkLabel}
        data-testid={dataTestId}
      />
    )
  }
  return <ViewPackageTableCell value={value} />
}

ServiceLinkTableCell.displayName = 'ServiceLinkTableCell'
