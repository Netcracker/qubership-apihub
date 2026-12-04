import { type FC, memo, type ReactNode } from 'react'
import type { Row } from '@tanstack/react-table'
import { Box, IconButton, Link, Tooltip, Typography } from '@mui/material'
import { styled } from '@mui/material/styles'
import KeyboardArrowDownOutlinedIcon from '@mui/icons-material/KeyboardArrowDownOutlined'
import KeyboardArrowRightOutlinedIcon from '@mui/icons-material/KeyboardArrowRightOutlined'
import type { Service } from '@agents/entities/services'
import { useEventBus } from '../../../../EventBusProvider'
import { useParams } from 'react-router-dom'
import { RELEASE_VERSION_STATUS, type VersionStatus } from '@netcracker/qubership-apihub-ui-shared/entities/version-status'
import type { Spec } from '@netcracker/qubership-apihub-ui-shared/entities/specs'
import { isEmpty } from '@netcracker/qubership-apihub-ui-shared/utils/arrays'
import { OverflowTooltip } from '@netcracker/qubership-apihub-ui-shared/components/OverflowTooltip'
import { LockIcon } from '@netcracker/qubership-apihub-ui-shared/icons/LockIcon'
import { SpecLogo } from '@netcracker/qubership-apihub-ui-shared/components/SpecLogo'
import { DotIndicator } from '@netcracker/qubership-apihub-ui-shared/components/DotIndicator'
import { ErrorIndicator } from '@netcracker/qubership-apihub-ui-shared/components/ErrorIndicators/ErrorIndicator'
import { PUBLICATION_ERROR_MESSAGES } from '@netcracker/qubership-apihub-ui-shared/utils/publicationErrorMessages'
import type { PackageKey } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import type { VersionKey } from '@agents/entities/keys'
import { SnapshotDocumentErrorIndicator } from './SnapshotDocumentErrorIndicator'
import { hasPromotionGrant } from './PromoteVersionStep/servicesToPromote'

const PUBLICATION_FAILED_TOOLTIP = 'Publication failed. Click View Details to see details.'
const RELEASE_REFUSED_DOCUMENT_ERRORS_TOOLTIP =
  'This service has documents with errors and cannot be promoted with the Release status. Promote it with the Draft status, or fix the specification and create a new snapshot.'
const RELEASE_REFUSED_SERVICE_ERRORS_TOOLTIP =
  'There were errors when processing this service, so it cannot be promoted with the Release status. Promote it with the Draft status, or fix them and create a new snapshot.'

export type ServiceOrDocumentationTableCellProps = {
  value: Row<CellData>
  /**
   * The status that the service is promoted with, given only where the service can be selected for a promotion. A
   * service without the grant for the status gets the lock, and with Release the error markers say why the service
   * cannot be selected.
   */
  promoteStatus?: VersionStatus
  serviceNameAdornment?: ReactNode
}

type CellData = Partial<{
  service: Service
  spec: Spec
  snapshotHasErrors: boolean
  snapshotChangelogHasErrors: boolean
  publicationFailed: boolean
  snapshotPackageKey: PackageKey
  snapshotVersionKey: VersionKey
}>

// Not memo: TanStack keeps the same row object when the row opens, and memo would keep the chevron closed
export const ServiceOrDocumentationTableCell: FC<ServiceOrDocumentationTableCellProps> = (
  {
    value: {
      getCanExpand,
      getToggleExpandedHandler,
      getIsExpanded,
      parentRow,
      original: { service, spec, snapshotHasErrors, snapshotChangelogHasErrors, publicationFailed },
    },
    promoteStatus,
    serviceNameAdornment,
  },
) => {
  const { agentId, namespaceKey } = useParams()
  const { showSpecificationDialog } = useEventBus()

  if (service && isEmpty(service.specs)) {
    return (
      <ItemName>
        <OverflowTooltip title={service.key}>
          <Typography noWrap variant="inherit" color="action.disabled" pl={3}>{service.key}</Typography>
        </OverflowTooltip>
        {serviceNameAdornment}
      </ItemName>
    )
  }

  const documentErrorsPackageKey = parentRow?.original.snapshotHasErrors
    ? parentRow.original.snapshotPackageKey
    : undefined
  const documentErrorsVersionKey = parentRow?.original.snapshotVersionKey

  const isReleasePromotion = promoteStatus === RELEASE_VERSION_STATUS

  return (
    <Box display="flex" alignItems="center" gap={1} pl={3} height={19}>
      {getCanExpand() && (
        <IconButton sx={{ p: 0, ml: -3 }} onClick={getToggleExpandedHandler()}>
          {getIsExpanded()
            ? <KeyboardArrowDownOutlinedIcon sx={{ fontSize: '16px' }}/>
            : <KeyboardArrowRightOutlinedIcon sx={{ fontSize: '16px' }}/>}
        </IconButton>
      )}
      {service && (<>
          <ItemName>
            <OverflowTooltip title={service.key}>
              <Typography noWrap variant="inherit">{service.key}</Typography>
            </OverflowTooltip>
            {serviceNameAdornment}
          </ItemName>
          <SnapshotServiceErrorIndicator
            hasErrors={snapshotHasErrors ?? false}
            changelogHasErrors={snapshotChangelogHasErrors ?? false}
            publicationFailed={publicationFailed ?? false}
            isReleasePromotion={isReleasePromotion}
          />
          {promoteStatus !== undefined && !hasPromotionGrant(service, promoteStatus) && (
            <Tooltip title="No grants to publish the service">
              <Box><LockIcon/></Box>
            </Tooltip>
          )}
        </>
      )}
      {spec && (
        <ItemName>
          <SpecLogo value={spec.type}/>
          <OverflowTooltip title={spec.name}>
            <Link
              noWrap
              onClick={() => showSpecificationDialog({
                spec: spec,
                agentId: agentId,
                namespaceKey: namespaceKey,
                service: parentRow?.original.service,
              })}
            >
              {spec.name}
            </Link>
          </OverflowTooltip>
          {documentErrorsPackageKey && documentErrorsVersionKey && (
            <SnapshotDocumentErrorIndicator
              specKey={spec.key}
              snapshotPackageKey={documentErrorsPackageKey}
              snapshotVersionKey={documentErrorsVersionKey}
            />
          )}
        </ItemName>
      )}
    </Box>
  )
}

type SnapshotServiceErrorIndicatorProps = {
  hasErrors: boolean
  changelogHasErrors: boolean
  publicationFailed: boolean
  isReleasePromotion: boolean
}

const SnapshotServiceErrorIndicator: FC<SnapshotServiceErrorIndicatorProps> = memo<
  SnapshotServiceErrorIndicatorProps
>(({ hasErrors, changelogHasErrors, publicationFailed, isReleasePromotion }) => (
  <>
    {hasErrors && (
      <ServiceDocumentErrorsDot
        color="error"
        tooltip={isReleasePromotion ? RELEASE_REFUSED_DOCUMENT_ERRORS_TOOLTIP : undefined}
        data-testid="ServiceDocumentErrorsIndicator"
      />
    )}
    {/* Only a published service has a comparison, so a failed publication never has changelog errors */}
    <ErrorIndicator
      hasProblems={changelogHasErrors || publicationFailed}
      tooltip={getServiceErrorTooltip(publicationFailed, isReleasePromotion)}
      fontSize="extra-small"
      data-testid="ServiceErrorIndicator"
    />
  </>
))

SnapshotServiceErrorIndicator.displayName = 'SnapshotServiceErrorIndicator'

const ServiceDocumentErrorsDot = styled(DotIndicator)({
  alignSelf: 'flex-start',
})

const ItemName = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(0.5),
  minWidth: 0,
}))

function getServiceErrorTooltip(publicationFailed: boolean, isReleasePromotion: boolean): string {
  if (publicationFailed) {
    return PUBLICATION_FAILED_TOOLTIP
  }
  return isReleasePromotion
    ? RELEASE_REFUSED_SERVICE_ERRORS_TOOLTIP
    : PUBLICATION_ERROR_MESSAGES.packageVersion.changelog
}
