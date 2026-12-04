import { Box } from '@mui/material'
import { type FC, memo, useCallback, useMemo } from 'react'

import { Changes } from '@netcracker/qubership-apihub-ui-shared/components/Changes'
import { TextWithOverflowTooltip } from '@netcracker/qubership-apihub-ui-shared/components/TextWithOverflowTooltip'
import type { ServiceKey } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import type { Spec } from '@netcracker/qubership-apihub-ui-shared/entities/specs'
import type { VersionStatus } from '@netcracker/qubership-apihub-ui-shared/entities/version-status'
import type { PublishDetails } from '@netcracker/qubership-apihub-ui-shared/utils/packages-builder'

import type { PublishConfig, ServiceConfig } from '@agents/entities/publish-config'
import { EMPTY_PUBLISH_DETAILS } from '@agents/entities/publish-details'
import type { Service } from '@agents/entities/services'
import { usePromoteVersionPublicationOptions } from '../../ServicesPageProvider/ServicesPublicationOptionsProvider'
import { BaselinePackageTableCell } from '../BaselinePackageTableCell'
import { BwcStatusTableCell } from '../BwcStatusTableCell'
import { getServicePublishDetails } from '../CreateSnapshotStep/snapshotPublications'
import { PublicationActionTableCell } from '../PublicationActionTableCell'
import { PublicationStatusIndicator } from '../PublicationStatusIndicator'
import { ServiceOrDocumentationTableCell } from '../ServiceOrDocumentationTableCell'
import type { ServiceSectionModel } from '../ServiceSections/ServiceSection'
import { ServiceSections } from '../ServiceSections/ServiceSections'
import {
  BASELINE_PACKAGE_COLUMN_ID,
  SERVICE_OR_DOCUMENTATION_COLUMN_ID,
  type ServiceTableColumn,
  type ServiceTableLink,
} from '../ServiceSections/ServiceTable'
import { useAllPublicationDetails } from '../useAllPublicationDetails'
import { ViewDocumentDetailsTableCell } from '../ViewDocumentDetailsTableCell'
import { ViewPackageTableCell } from '../ViewPackageTableCell'
import {
  type BwcStatus,
  filterByBwcStatus,
  getVersionPatternName,
  type ServiceToPromote,
  type VersionPatternSplit,
} from './servicesToPromote'
import { useServicePromoteDetails } from './useServicePromoteDetails'

const SERVICES_TO_PROMOTE_SECTION_ID = 'services-to-promote'
const MATCHING_PROMOTION_VERSION_SECTION_ID = 'matching-promotion-version'
const NOT_MATCHING_PROMOTION_VERSION_SECTION_ID = 'not-matching-promotion-version'
const SERVICES_TO_PROMOTE_TOOLTIP =
  'Services that were published in the snapshot from the previous step and have a baseline package. Select them and set the status and version to promote to APIHUB.'
const MATCHING_PROMOTION_VERSION_TOOLTIP =
  'These services match the selected status and version for promotion, including each service\'s version pattern.'
const NOT_MATCHING_PROMOTION_VERSION_TOOLTIP =
  'These services cannot be promoted with the current status and version. The version may not match the version pattern.'
const BASELINE_VERSION_COLUMN_ID = 'baseline-version'
const CHANGES_COLUMN_ID = 'changes'
const VERSION_PATTERN_COLUMN_ID = 'version-pattern'
const BWC_STATUS_COLUMN_ID = 'bwc-status'
const PUBLISH_STATUS_COLUMN_ID = 'publish-status'

type PromotionServiceRow = Partial<
  & ServiceToPromote
  & {
    spec: Spec
    children: PromotionServiceRow[]
    serviceConfig: ServiceConfig
    publishDetails: PublishDetails
    builderId: string
  }
>

const BASELINE_PACKAGE_COLUMN: ServiceTableColumn<PromotionServiceRow> = {
  id: BASELINE_PACKAGE_COLUMN_ID,
  header: 'Baseline Package',
  cell: row => <BaselinePackageTableCell value={row} />,
}

const BASELINE_VERSION_COLUMN: ServiceTableColumn<PromotionServiceRow> = {
  id: BASELINE_VERSION_COLUMN_ID,
  header: 'Baseline Version',
  cell: ({ original: { service, baselineVersion } }) =>
    service && baselineVersion && <TextTableCell text={baselineVersion} />,
}

const CHANGES_COLUMN: ServiceTableColumn<PromotionServiceRow> = {
  id: CHANGES_COLUMN_ID,
  header: 'Changes',
  cell: ({ original: { service, changeSummary } }) => service && <Changes mode="compact" value={changeSummary} />,
}

const VERSION_PATTERN_COLUMN: ServiceTableColumn<PromotionServiceRow> = {
  id: VERSION_PATTERN_COLUMN_ID,
  header: 'Version Pattern',
  cell: ({ original: { service } }) =>
    service?.baseline && <TextTableCell text={getVersionPatternName(service.baseline.releaseVersionPattern)} />,
}

const BWC_STATUS_COLUMN: ServiceTableColumn<PromotionServiceRow> = {
  id: BWC_STATUS_COLUMN_ID,
  header: 'BWC Status',
  cell: row => <BwcStatusTableCell value={row} />,
}

const PUBLISH_STATUS_COLUMN: ServiceTableColumn<PromotionServiceRow> = {
  id: PUBLISH_STATUS_COLUMN_ID,
  header: 'Publish Status',
  // Only a promoted service has a publication, and its status stays when the fields or the selection change
  cell: ({ original }) => original.serviceConfig && <PromoteVersionDetailsTableCell value={original} />,
}

const serviceLink: ServiceTableLink<PromotionServiceRow> = row => {
  const { spec, serviceConfig, publishDetails } = row.original
  if (spec) {
    return <ViewDocumentDetailsTableCell value={row} />
  }
  if (serviceConfig) {
    return (
      <PublicationActionTableCell
        serviceConfig={serviceConfig}
        publishDetails={publishDetails ?? EMPTY_PUBLISH_DETAILS}
        versionLinkLabel="View Version"
        data-testid="PromotedVersionButton"
      />
    )
  }
  return <ViewPackageTableCell value={row} />
}

type PromoteVersionStepSectionsProps = {
  servicesToPromote: ReadonlyArray<ServiceToPromote>
  versionPatternSplit: VersionPatternSplit | undefined
  promoteStatus: VersionStatus | undefined
  selectable: boolean
  selected: ReadonlyArray<ServiceKey>
  onSelect: (selected: ServiceKey[]) => void
  searchValue: string
  bwcStatusFilter: BwcStatus | undefined
  isLoading: boolean
}

export const PromoteVersionStepSections: FC<PromoteVersionStepSectionsProps> = memo<PromoteVersionStepSectionsProps>(({
  servicesToPromote,
  versionPatternSplit,
  promoteStatus,
  selectable,
  selected,
  onSelect,
  searchValue,
  bwcStatusFilter,
  isLoading,
}) => {
  const { promotePublicationOptions: { config } } = usePromoteVersionPublicationOptions()
  const [allPublishDetails] = useAllPublicationDetails({ config })

  const columns = useMemo(() => getColumns(undefined, config), [config])
  const matchingColumns = useMemo(() => getColumns(promoteStatus, config), [config, promoteStatus])

  const isSelectable = useCallback(
    (service: Service) => selectable && (versionPatternSplit?.promotableServiceKeys.has(service.key) ?? false),
    [selectable, versionPatternSplit],
  )

  const sections = useMemo<ReadonlyArray<ServiceSectionModel<PromotionServiceRow>>>(() => {
    const toRows = (shownServicesToPromote: ReadonlyArray<ServiceToPromote>): PromotionServiceRow[] =>
      filterByBwcStatus(shownServicesToPromote, bwcStatusFilter)
        .map(serviceToPromote => toPromotionServiceRow(serviceToPromote, config, allPublishDetails))
    if (!versionPatternSplit) {
      return [{
        id: SERVICES_TO_PROMOTE_SECTION_ID,
        title: 'Services to Promote',
        tooltip: SERVICES_TO_PROMOTE_TOOLTIP,
        columns: columns,
        link: serviceLink,
        rows: toRows(servicesToPromote),
      }]
    }
    return [
      {
        id: MATCHING_PROMOTION_VERSION_SECTION_ID,
        title: 'Matching Promotion Version',
        tooltip: MATCHING_PROMOTION_VERSION_TOOLTIP,
        columns: matchingColumns,
        link: serviceLink,
        rows: toRows(versionPatternSplit.matching),
        selection: { selected: selected, onSelect: onSelect, isSelectable: isSelectable },
      },
      {
        id: NOT_MATCHING_PROMOTION_VERSION_SECTION_ID,
        title: 'Not Matching Promotion Version',
        tooltip: NOT_MATCHING_PROMOTION_VERSION_TOOLTIP,
        columns: columns,
        link: serviceLink,
        rows: toRows(versionPatternSplit.notMatching),
      },
    ]
  }, [
    allPublishDetails,
    bwcStatusFilter,
    columns,
    config,
    isSelectable,
    matchingColumns,
    onSelect,
    selected,
    servicesToPromote,
    versionPatternSplit,
  ])

  return <ServiceSections sections={sections} searchValue={searchValue} isLoading={isLoading} />
})

PromoteVersionStepSections.displayName = 'PromoteVersionStepSections'

type PromoteVersionDetailsTableCellProps = {
  value: PromotionServiceRow
}

const PromoteVersionDetailsTableCell: FC<PromoteVersionDetailsTableCellProps> = memo<
  PromoteVersionDetailsTableCellProps
>(({
  value: {
    serviceConfig,
    builderId,
    publishDetails = EMPTY_PUBLISH_DETAILS,
  },
}) => {
  // Starts the build in the browser; its outcome reaches the cell through the statuses poll of the table
  useServicePromoteDetails({ serviceConfig, builderId })

  if (!serviceConfig) {
    return null
  }

  return <PublicationStatusIndicator publishDetails={publishDetails} />
})

PromoteVersionDetailsTableCell.displayName = 'PromoteVersionDetailsTableCell'

type TextTableCellProps = {
  text: string
}

const TextTableCell: FC<TextTableCellProps> = ({ text }) => (
  <Box display="flex">
    <TextWithOverflowTooltip variant="inherit" tooltipText={text}>{text}</TextWithOverflowTooltip>
  </Box>
)

TextTableCell.displayName = 'TextTableCell'

function toPromotionServiceRow(
  serviceToPromote: ServiceToPromote,
  config: PublishConfig | undefined,
  allPublishDetails: ReadonlyArray<PublishDetails>,
): PromotionServiceRow {
  const serviceConfig = config?.serviceConfigs.find(({ serviceId }) => serviceId === serviceToPromote.service.key)
  return {
    ...serviceToPromote,
    children: serviceToPromote.service.specs.map(spec => ({ spec })),
    serviceConfig: serviceConfig,
    publishDetails: serviceConfig ? getServicePublishDetails(allPublishDetails, serviceConfig) : EMPTY_PUBLISH_DETAILS,
    builderId: config?.builderId,
  }
}

// The lock and the reasons of a disabled row show only in the section whose rows can be selected
function getColumns(
  promoteStatus: VersionStatus | undefined,
  config: PublishConfig | undefined,
): ReadonlyArray<ServiceTableColumn<PromotionServiceRow>> {
  const serviceColumns: ReadonlyArray<ServiceTableColumn<PromotionServiceRow>> = [
    {
      id: SERVICE_OR_DOCUMENTATION_COLUMN_ID,
      header: 'Service / Documentation',
      cell: row => <ServiceOrDocumentationTableCell value={row} promoteStatus={promoteStatus} />,
    },
    BASELINE_PACKAGE_COLUMN,
    BASELINE_VERSION_COLUMN,
    CHANGES_COLUMN,
    VERSION_PATTERN_COLUMN,
    BWC_STATUS_COLUMN,
  ]
  return config ? [...serviceColumns, PUBLISH_STATUS_COLUMN] : serviceColumns
}
