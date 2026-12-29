import { Button } from '@mui/material'
import { type FC, memo, useMemo, useState } from 'react'

import { SearchBar } from '@netcracker/qubership-apihub-ui-shared/components/SearchBar'

import type { Service } from '@agents/entities/services'
import { ServiceLabelsTableCell } from '../ServiceLabelsTableCell'
import { ServiceOrDocumentationTableCell } from '../ServiceOrDocumentationTableCell'
import { type ServiceRow, toServiceRowWithDocuments } from '../ServiceSections/serviceRows'
import type { ServiceSectionModel } from '../ServiceSections/ServiceSection'
import { ServiceSections } from '../ServiceSections/ServiceSections'
import {
  SERVICE_LABELS_COLUMN_ID,
  type ServiceTableColumn,
  type ServiceTableLink,
} from '../ServiceSections/ServiceTable'
import { BASELINE_PACKAGE_COLUMN, SERVICE_OR_DOCUMENTATION_COLUMN } from '../ServiceSections/serviceTableColumns'
import { StepToolbar, StepToolbarSearch } from '../StepToolbar'
import { ViewPackageTableCell } from '../ViewPackageTableCell'
import {
  type DiscoveredServiceGroup,
  getDiscoveredServiceGroup,
  WITH_BASELINE_PACKAGE_GROUP,
  WITHOUT_API_DOCUMENTS_GROUP,
  WITHOUT_BASELINE_PACKAGE_GROUP,
} from './discoveredServiceGroups'
import { ServiceLabelWarningIndicator } from './ServiceLabelWarningIndicator'

type DiscoveredServiceSectionHeader = Readonly<{
  group: DiscoveredServiceGroup
  title: string
  tooltip: string
}>

type DiscoveredServicesProps = {
  services: ReadonlyArray<Service>
  isRestartDiscoveryDisabled: boolean
  onRestartDiscovery: () => void
}

const DISCOVERED_SERVICE_SECTION_HEADERS: ReadonlyArray<DiscoveredServiceSectionHeader> = [
  {
    group: WITH_BASELINE_PACKAGE_GROUP,
    title: 'Services with Baseline Package',
    tooltip:
      'These services have a linked baseline package and API documents discovered in the selected cloud and namespace. You can select them when you create a snapshot on the next step.',
  },
  {
    group: WITHOUT_BASELINE_PACKAGE_GROUP,
    title: 'Services without a Baseline Package',
    tooltip:
      'These services were discovered but no baseline package is linked to them. You can include them in a snapshot only when the baseline version is No previous version. They cannot be promoted until a baseline package is configured.',
  },
  {
    group: WITHOUT_API_DOCUMENTS_GROUP,
    title: 'Services without API Documents',
    tooltip:
      'These services were discovered but the agent found no API documents to publish. They cannot be selected for a snapshot.',
  },
]

const DISCOVERED_SERVICE_COLUMNS: ReadonlyArray<ServiceTableColumn<ServiceRow>> = [
  {
    ...SERVICE_OR_DOCUMENTATION_COLUMN,
    cell: row => (
      <ServiceOrDocumentationTableCell
        value={row}
        serviceNameAdornment={row.original.service && <ServiceLabelWarningIndicator service={row.original.service} />}
      />
    ),
  },
  {
    id: SERVICE_LABELS_COLUMN_ID,
    header: 'Labels',
    cell: row => <ServiceLabelsTableCell value={row} />,
  },
  BASELINE_PACKAGE_COLUMN,
]

const viewPackageLink: ServiceTableLink<ServiceRow> = row => <ViewPackageTableCell value={row} />

export const DiscoveredServices: FC<DiscoveredServicesProps> = memo<DiscoveredServicesProps>(({
  services,
  isRestartDiscoveryDisabled,
  onRestartDiscovery,
}) => {
  const [searchValue, setSearchValue] = useState('')

  const sections = useMemo<ReadonlyArray<ServiceSectionModel<ServiceRow>>>(
    () =>
      DISCOVERED_SERVICE_SECTION_HEADERS.map(({ group, title, tooltip }) => ({
        id: group,
        title: title,
        tooltip: tooltip,
        columns: DISCOVERED_SERVICE_COLUMNS,
        link: viewPackageLink,
        rows: services
          .filter(service => getDiscoveredServiceGroup(service) === group)
          .map(toServiceRowWithDocuments),
      })),
    [services],
  )

  return (
    <>
      <StepToolbar>
        <Button
          data-testid="RestartDiscoveryButton"
          variant="outlined"
          disabled={isRestartDiscoveryDisabled}
          onClick={onRestartDiscovery}
        >
          Restart Discovery
        </Button>
        <StepToolbarSearch>
          <SearchBar value={searchValue} onValueChange={setSearchValue} />
        </StepToolbarSearch>
      </StepToolbar>
      <ServiceSections sections={sections} searchValue={searchValue} isLoading={false} />
    </>
  )
})

DiscoveredServices.displayName = 'DiscoveredServices'
