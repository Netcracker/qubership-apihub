import { type FC, memo, useCallback, useMemo } from 'react'

import type { ServiceKey } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import {
  COMPLETE_PUBLISH_STATUS,
  type PublishDetails,
  RUNNING_PUBLISH_STATUS,
} from '@netcracker/qubership-apihub-ui-shared/utils/packages-builder'

import type { VersionKey } from '@agents/entities/keys'
import type { Service } from '@agents/entities/services'
import { getPreviousVersionOptionLabel } from '@agents/entities/snapshots'
import {
  type SnapshotPublication,
  useSnapshotPublications,
} from '../../ServicesPageProvider/CreateSnapshotStateProvider'
import { BaselinePackageTableCell } from '../BaselinePackageTableCell'
import { getServicePublishDetails } from '../publications'
import { PublicationStatusIndicator } from '../PublicationStatusIndicator'
import { ServiceLinkTableCell } from '../ServiceLinkTableCell'
import { type ServiceRow, toServiceRowWithDocuments, toServiceRowWithPublication } from '../ServiceSections/serviceRows'
import type { ServiceSectionModel, ServiceSectionSummaryItem } from '../ServiceSections/ServiceSection'
import { ServiceSections } from '../ServiceSections/ServiceSections'
import type { ServiceTableColumn, ServiceTableLink } from '../ServiceSections/ServiceTable'
import {
  BASELINE_PACKAGE_COLUMN,
  PUBLISH_STATUS_COLUMN,
  SERVICE_OR_DOCUMENTATION_COLUMN,
} from '../ServiceSections/serviceTableColumns'
import { useSnapshotPublicationDetails } from '../useAllPublicationDetails'
import type { BaselineVersionSplit } from './snapshotForm'
import { getSnapshotPublishDetails } from './snapshotPublications'

const SERVICES_FROM_DISCOVERY_SECTION_ID = 'services-from-discovery'
const MATCHING_BASELINE_VERSION_SECTION_ID = 'matching-baseline-version'
const NOT_MATCHING_BASELINE_VERSION_SECTION_ID = 'not-matching-baseline-version'
const SERVICES_FROM_DISCOVERY_TOOLTIP =
  'These services have API documents from the Discover Services step. Enter snapshot and baseline versions above to see which services match and can be selected.'
const MATCHING_BASELINE_VERSION_TOOLTIP =
  'These services have a baseline package for the selected baseline version. Select them to include in this snapshot.'
const NOT_MATCHING_BASELINE_VERSION_TOOLTIP =
  'These services have no baseline package for the selected baseline version. They cannot be selected for a snapshot until you link a baseline package in the settings.'
const SNAPSHOT_SECTION_ID_PREFIX = 'snapshot-'
const SNAPSHOT_SECTION_TOOLTIP =
  'Services already published to the workspace as part of a snapshot created in this workflow.'
const SNAPSHOT_SUMMARY_VERSION_LABEL = 'Snapshot:'
const SNAPSHOT_SUMMARY_BASELINE_LABEL = 'Baseline Version:'
const SNAPSHOT_SUMMARY_SERVICES_LABEL = 'Services:'

const SNAPSHOT_SERVICE_COLUMNS: ReadonlyArray<ServiceTableColumn<ServiceRow>> = [
  SERVICE_OR_DOCUMENTATION_COLUMN,
  BASELINE_PACKAGE_COLUMN,
]

const SNAPSHOT_SERVICE_COLUMNS_WITH_PUBLICATION_STATUS: ReadonlyArray<ServiceTableColumn<ServiceRow>> = [
  ...SNAPSHOT_SERVICE_COLUMNS,
  PUBLISH_STATUS_COLUMN,
]

const serviceLink: ServiceTableLink<ServiceRow> = row => (
  <ServiceLinkTableCell value={row} versionLinkLabel="View Snapshot" data-testid="ViewSnapshotButton" />
)

type CreateSnapshotStepSectionsProps = {
  services: ReadonlyArray<Service>
  servicesOutsideSnapshots: ReadonlyArray<Service>
  areServicesLoading: boolean
  /** The services split by the baseline version; `undefined` until both versions are entered. */
  baselineVersionSplit: BaselineVersionSplit | undefined
  baselineVersion: VersionKey
  selectable: boolean
  selected: ReadonlyArray<ServiceKey>
  onSelect: (selected: ServiceKey[]) => void
  searchValue: string
}

export const CreateSnapshotStepSections: FC<CreateSnapshotStepSectionsProps> = memo<CreateSnapshotStepSectionsProps>(({
  services,
  servicesOutsideSnapshots,
  areServicesLoading,
  baselineVersionSplit,
  baselineVersion,
  selectable,
  selected,
  onSelect,
  searchValue,
}) => {
  const { snapshotPublications } = useSnapshotPublications()
  const allPublishDetails = useSnapshotPublicationDetails(snapshotPublications)

  const isSelectable = useCallback(() => selectable, [selectable])

  const sections = useMemo<ReadonlyArray<ServiceSectionModel<ServiceRow>>>(() => {
    const snapshotSections = snapshotPublications.map((snapshotPublication, index) => {
      const snapshotPublishDetails = getSnapshotPublishDetails(snapshotPublication, allPublishDetails)
      return {
        id: `${SNAPSHOT_SECTION_ID_PREFIX}${index + 1}`,
        summary: toSnapshotSummary(snapshotPublication),
        tooltip: SNAPSHOT_SECTION_TOOLTIP,
        status: snapshotPublishDetails.status === RUNNING_PUBLISH_STATUS
          ? null
          : <PublicationStatusIndicator publishDetails={snapshotPublishDetails} />,
        columns: SNAPSHOT_SERVICE_COLUMNS_WITH_PUBLICATION_STATUS,
        link: serviceLink,
        rows: getSnapshotSectionRows(snapshotPublication, services, allPublishDetails),
      }
    })
    if (!baselineVersionSplit) {
      return [
        ...snapshotSections,
        {
          id: SERVICES_FROM_DISCOVERY_SECTION_ID,
          title: 'Services From Discovery',
          tooltip: SERVICES_FROM_DISCOVERY_TOOLTIP,
          columns: SNAPSHOT_SERVICE_COLUMNS,
          link: serviceLink,
          rows: servicesOutsideSnapshots.map(toServiceRowWithDocuments),
        },
      ]
    }
    return [
      ...snapshotSections,
      {
        id: MATCHING_BASELINE_VERSION_SECTION_ID,
        title: 'Matching Baseline Version',
        tooltip: MATCHING_BASELINE_VERSION_TOOLTIP,
        columns: SNAPSHOT_SERVICE_COLUMNS,
        link: serviceLink,
        rows: baselineVersionSplit.matching.map(toServiceRowWithDocuments),
        selection: { selected: selected, onSelect: onSelect, isSelectable: isSelectable },
      },
      {
        id: NOT_MATCHING_BASELINE_VERSION_SECTION_ID,
        title: 'Not Matching Baseline Version',
        tooltip: NOT_MATCHING_BASELINE_VERSION_TOOLTIP,
        columns: getNotMatchingColumns(baselineVersion),
        link: serviceLink,
        rows: baselineVersionSplit.notMatching.map(toServiceRowWithDocuments),
      },
    ]
  }, [
    allPublishDetails,
    baselineVersion,
    baselineVersionSplit,
    isSelectable,
    onSelect,
    selected,
    services,
    servicesOutsideSnapshots,
    snapshotPublications,
  ])

  return <ServiceSections sections={sections} searchValue={searchValue} isLoading={areServicesLoading} />
})

CreateSnapshotStepSections.displayName = 'CreateSnapshotStepSections'

// The warning of a service without a baseline package names the version that the service cannot be compared with
function getNotMatchingColumns(baselineVersion: VersionKey): ReadonlyArray<ServiceTableColumn<ServiceRow>> {
  const noBaselinePackageTooltip =
    `No baseline package matches this service for baseline version ${baselineVersion}. This service cannot be selected for this snapshot. To link a package, set the service name in the baseline package settings.`
  return [
    SERVICE_OR_DOCUMENTATION_COLUMN,
    {
      ...BASELINE_PACKAGE_COLUMN,
      cell: row => <BaselinePackageTableCell value={row} noBaselinePackageTooltip={noBaselinePackageTooltip} />,
    },
  ]
}

function toSnapshotSummary({ name, baseline, config }: SnapshotPublication): ReadonlyArray<ServiceSectionSummaryItem> {
  return [
    { label: SNAPSHOT_SUMMARY_VERSION_LABEL, value: name },
    { label: SNAPSHOT_SUMMARY_BASELINE_LABEL, value: getPreviousVersionOptionLabel(baseline) },
    { label: SNAPSHOT_SUMMARY_SERVICES_LABEL, value: String(config.serviceConfigs.length) },
  ]
}

function getSnapshotSectionRows(
  { name, config }: SnapshotPublication,
  services: ReadonlyArray<Service>,
  allPublishDetails: ReadonlyArray<PublishDetails>,
): ServiceRow[] {
  return config.serviceConfigs.flatMap(serviceConfig => {
    const service = services.find(({ key }) => key === serviceConfig.serviceId)
    // The services of the step hold every service of a snapshot, since "Restart Discovery" clears the snapshots; the
    // guard narrows the type
    if (!service) {
      return []
    }
    const publishDetails = getServicePublishDetails(allPublishDetails, serviceConfig)
    const isPublished = publishDetails.status === COMPLETE_PUBLISH_STATUS
    return [{
      ...toServiceRowWithPublication(service, serviceConfig, publishDetails),
      snapshotHasErrors: isPublished && (publishDetails.hasErrors ?? false),
      snapshotChangelogHasErrors: isPublished && (publishDetails.changelogHasErrors ?? false),
      snapshotPackageKey: serviceConfig.packageId,
      snapshotVersionKey: name,
    }]
  })
}
