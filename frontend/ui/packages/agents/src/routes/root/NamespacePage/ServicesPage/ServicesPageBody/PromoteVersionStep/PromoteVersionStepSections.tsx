import { Box } from '@mui/material'
import { type FC, memo, useCallback, useMemo } from 'react'

import { Changes } from '@netcracker/qubership-apihub-ui-shared/components/Changes'
import { TextWithOverflowTooltip } from '@netcracker/qubership-apihub-ui-shared/components/TextWithOverflowTooltip'
import type { ServiceKey } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import type { Spec } from '@netcracker/qubership-apihub-ui-shared/entities/specs'
import { PUBLISH_STATUSES, type VersionStatus } from '@netcracker/qubership-apihub-ui-shared/entities/version-status'
import {
  ERROR_PUBLISH_STATUS,
  type PublishDetails,
} from '@netcracker/qubership-apihub-ui-shared/utils/packages-builder'

import type { ServiceConfig } from '@agents/entities/publish-config'
import { EMPTY_PUBLISH_DETAILS } from '@agents/entities/publish-details'
import type { Service } from '@agents/entities/services'
import {
  type PromotedVersion,
  usePromotedVersions,
} from '../../ServicesPageProvider/ServicesPublicationOptionsProvider'
import { BaselinePackageTableCell } from '../BaselinePackageTableCell'
import { BwcStatusTableCell } from '../BwcStatusTableCell'
import { getServicePublishDetails } from '../CreateSnapshotStep/snapshotPublications'
import { PublicationActionTableCell } from '../PublicationActionTableCell'
import { PublicationStatusIndicator } from '../PublicationStatusIndicator'
import { ServiceOrDocumentationTableCell } from '../ServiceOrDocumentationTableCell'
import type { ServiceSectionModel, ServiceSectionSummaryItem } from '../ServiceSections/ServiceSection'
import { ServiceSections } from '../ServiceSections/ServiceSections'
import {
  BASELINE_PACKAGE_COLUMN_ID,
  CHANGES_COLUMN_ID,
  SERVICE_OR_DOCUMENTATION_COLUMN_ID,
  type ServiceTableColumn,
  type ServiceTableLink,
} from '../ServiceSections/ServiceTable'
import { usePromotedVersionPublicationDetails } from '../useAllPublicationDetails'
import { ViewDocumentDetailsTableCell } from '../ViewDocumentDetailsTableCell'
import { ViewPackageTableCell } from '../ViewPackageTableCell'
import {
  type BwcStatus,
  filterByBwcStatus,
  getLatestServiceConfigs,
  getPromotedVersionServiceConfigs,
  getVersionPatternName,
  type ServiceToPromote,
  type VersionPatternSplit,
} from './servicesToPromote'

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
const VERSION_PATTERN_COLUMN_ID = 'version-pattern'
const BWC_STATUS_COLUMN_ID = 'bwc-status'
const PUBLISH_STATUS_COLUMN_ID = 'publish-status'
const PROMOTED_VERSION_SECTION_ID_PREFIX = 'promoted-version-'
const PROMOTED_VERSION_SUMMARY_VERSION_LABEL = 'Promoted Version:'
const PROMOTED_VERSION_SUMMARY_STATUS_LABEL = 'Status:'
const PROMOTED_VERSION_SUMMARY_SERVICES_LABEL = 'Services:'

type PromotionServiceRow = Partial<
  & ServiceToPromote
  & {
    spec: Spec
    children: PromotionServiceRow[]
    serviceConfig: ServiceConfig
    publishDetails: PublishDetails
    publicationFailed: boolean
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
  header: 'Publication Status',
  cell: ({ original: { publishDetails } }) =>
    publishDetails && <PublicationStatusIndicator publishDetails={publishDetails} />,
}

const COMMON_SERVICE_COLUMNS: ReadonlyArray<ServiceTableColumn<PromotionServiceRow>> = [
  BASELINE_PACKAGE_COLUMN,
  BASELINE_VERSION_COLUMN,
  CHANGES_COLUMN,
  VERSION_PATTERN_COLUMN,
  BWC_STATUS_COLUMN,
]

const PROMOTE_SERVICE_COLUMNS: ReadonlyArray<ServiceTableColumn<PromotionServiceRow>> = [
  {
    id: SERVICE_OR_DOCUMENTATION_COLUMN_ID,
    header: 'Service / Documentation',
    cell: row => <ServiceOrDocumentationTableCell value={row} />,
  },
  ...COMMON_SERVICE_COLUMNS,
]

const PUBLICATION_COLUMNS: ReadonlyArray<ServiceTableColumn<PromotionServiceRow>> = [
  ...PROMOTE_SERVICE_COLUMNS,
  PUBLISH_STATUS_COLUMN,
]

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
  servicesOutsidePromotedVersions: ReadonlyArray<ServiceToPromote>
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
  servicesOutsidePromotedVersions,
  versionPatternSplit,
  promoteStatus,
  selectable,
  selected,
  onSelect,
  searchValue,
  bwcStatusFilter,
  isLoading,
}) => {
  const { promotedVersions } = usePromotedVersions()
  const allPublishDetails = usePromotedVersionPublicationDetails(promotedVersions)

  // The table mounts its cells again for each new array of columns, so an array created on every selection would take
  // the focus away from the clicked checkbox
  const matchingColumns = useMemo(() => getMatchingColumns(promoteStatus), [promoteStatus])
  const matchingPublicationColumns = useMemo(() => [...matchingColumns, PUBLISH_STATUS_COLUMN], [matchingColumns])

  const isSelectable = useCallback(
    (service: Service) => selectable && (versionPatternSplit?.promotableServiceKeys.has(service.key) ?? false),
    [selectable, versionPatternSplit],
  )

  const sections = useMemo<ReadonlyArray<ServiceSectionModel<PromotionServiceRow>>>(() => {
    const latestServiceConfigs = getLatestServiceConfigs(promotedVersions)
    // Below the promoted sections, only a service whose publication failed has a config
    const toRows = (shownServicesToPromote: ReadonlyArray<ServiceToPromote>): PromotionServiceRow[] =>
      filterByBwcStatus(shownServicesToPromote, bwcStatusFilter).map(serviceToPromote => {
        const serviceConfig = latestServiceConfigs.get(serviceToPromote.service.key)
        return serviceConfig
          ? toServiceRowWithPublication(serviceToPromote, serviceConfig, allPublishDetails)
          : toServiceRowWithDocuments(serviceToPromote)
      })
    const promotedVersionSections = promotedVersions.map((promotedVersion, index) => ({
      id: `${PROMOTED_VERSION_SECTION_ID_PREFIX}${index + 1}`,
      summary: toPromotedVersionSummary(promotedVersion, allPublishDetails),
      // No status, as in the design; the empty place keeps the summary where the header of a snapshot has it
      status: null,
      columns: PUBLICATION_COLUMNS,
      link: serviceLink,
      rows: getPromotedVersionSectionRows(
        promotedVersion,
        filterByBwcStatus(servicesToPromote, bwcStatusFilter),
        allPublishDetails,
      ),
    }))
    if (!versionPatternSplit) {
      const servicesToPromoteRows = toRows(servicesOutsidePromotedVersions)
      return [
        ...promotedVersionSections,
        {
          id: SERVICES_TO_PROMOTE_SECTION_ID,
          title: 'Services to Promote',
          tooltip: SERVICES_TO_PROMOTE_TOOLTIP,
          columns: getPromoteServiceColumns(servicesToPromoteRows),
          link: serviceLink,
          rows: servicesToPromoteRows,
        },
      ]
    }
    const matchingRows = toRows(versionPatternSplit.matching)
    const notMatchingRows = toRows(versionPatternSplit.notMatching)
    return [
      ...promotedVersionSections,
      {
        id: MATCHING_PROMOTION_VERSION_SECTION_ID,
        title: 'Matching Promotion Version',
        tooltip: MATCHING_PROMOTION_VERSION_TOOLTIP,
        columns: hasFailedPublication(matchingRows) ? matchingPublicationColumns : matchingColumns,
        link: serviceLink,
        rows: matchingRows,
        selection: { selected: selected, onSelect: onSelect, isSelectable: isSelectable },
      },
      {
        id: NOT_MATCHING_PROMOTION_VERSION_SECTION_ID,
        title: 'Not Matching Promotion Version',
        tooltip: NOT_MATCHING_PROMOTION_VERSION_TOOLTIP,
        columns: getPromoteServiceColumns(notMatchingRows),
        link: serviceLink,
        rows: notMatchingRows,
      },
    ]
  }, [
    allPublishDetails,
    bwcStatusFilter,
    isSelectable,
    matchingColumns,
    matchingPublicationColumns,
    onSelect,
    promotedVersions,
    selected,
    servicesOutsidePromotedVersions,
    servicesToPromote,
    versionPatternSplit,
  ])

  return <ServiceSections sections={sections} searchValue={searchValue} isLoading={isLoading} />
})

PromoteVersionStepSections.displayName = 'PromoteVersionStepSections'

type TextTableCellProps = {
  text: string
}

const TextTableCell: FC<TextTableCellProps> = ({ text }) => (
  <Box display="flex">
    <TextWithOverflowTooltip variant="inherit" tooltipText={text}>{text}</TextWithOverflowTooltip>
  </Box>
)

TextTableCell.displayName = 'TextTableCell'

function toServiceRowWithDocuments(serviceToPromote: ServiceToPromote): PromotionServiceRow {
  return {
    ...serviceToPromote,
    children: serviceToPromote.service.specs.map(spec => ({ spec })),
  }
}

function toPromotedVersionSummary(
  promotedVersion: PromotedVersion,
  allPublishDetails: ReadonlyArray<PublishDetails>,
): ReadonlyArray<ServiceSectionSummaryItem> {
  const { version, status } = promotedVersion
  const serviceCount = getPromotedVersionServiceConfigs(promotedVersion, allPublishDetails).length
  return [
    { label: PROMOTED_VERSION_SUMMARY_VERSION_LABEL, value: version },
    { label: PROMOTED_VERSION_SUMMARY_STATUS_LABEL, value: PUBLISH_STATUSES.get(status) ?? status },
    { label: PROMOTED_VERSION_SUMMARY_SERVICES_LABEL, value: String(serviceCount) },
  ]
}

function getPromotedVersionSectionRows(
  promotedVersion: PromotedVersion,
  shownServicesToPromote: ReadonlyArray<ServiceToPromote>,
  allPublishDetails: ReadonlyArray<PublishDetails>,
): PromotionServiceRow[] {
  const serviceConfigs = getPromotedVersionServiceConfigs(promotedVersion, allPublishDetails)
  return shownServicesToPromote.flatMap(serviceToPromote => {
    const serviceConfig = getServiceConfig(serviceConfigs, serviceToPromote)
    return serviceConfig ? [toServiceRowWithPublication(serviceToPromote, serviceConfig, allPublishDetails)] : []
  })
}

function toServiceRowWithPublication(
  serviceToPromote: ServiceToPromote,
  serviceConfig: ServiceConfig,
  allPublishDetails: ReadonlyArray<PublishDetails>,
): PromotionServiceRow {
  const publishDetails = getServicePublishDetails(allPublishDetails, serviceConfig)
  return {
    ...toServiceRowWithDocuments(serviceToPromote),
    serviceConfig: serviceConfig,
    publishDetails: publishDetails,
    publicationFailed: publishDetails.status === ERROR_PUBLISH_STATUS,
  }
}

function getServiceConfig(
  serviceConfigs: ReadonlyArray<ServiceConfig>,
  { service }: ServiceToPromote,
): ServiceConfig | undefined {
  return serviceConfigs.find(({ serviceId }) => serviceId === service.key)
}

function getPromoteServiceColumns(
  rows: ReadonlyArray<PromotionServiceRow>,
): ReadonlyArray<ServiceTableColumn<PromotionServiceRow>> {
  return hasFailedPublication(rows) ? PUBLICATION_COLUMNS : PROMOTE_SERVICE_COLUMNS
}

function hasFailedPublication(rows: ReadonlyArray<PromotionServiceRow>): boolean {
  return rows.some(({ publicationFailed }) => publicationFailed ?? false)
}

function getMatchingColumns(
  promoteStatus: VersionStatus | undefined,
): ReadonlyArray<ServiceTableColumn<PromotionServiceRow>> {
  return [
    {
      id: SERVICE_OR_DOCUMENTATION_COLUMN_ID,
      header: 'Service / Documentation',
      cell: row => <ServiceOrDocumentationTableCell value={row} promoteStatus={promoteStatus} />,
    },
    ...COMMON_SERVICE_COLUMNS,
  ]
}
