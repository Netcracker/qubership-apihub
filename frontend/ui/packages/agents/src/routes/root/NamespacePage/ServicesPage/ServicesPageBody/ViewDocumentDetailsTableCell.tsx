import type { Row } from '@tanstack/react-table'
import { type FC, memo } from 'react'

import type { PackageKey, SpecKey } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import type { Spec } from '@netcracker/qubership-apihub-ui-shared/entities/specs'

import type { VersionKey } from '@agents/entities/keys'
import { useEventBus } from '../../../../EventBusProvider'
import { HoverLink } from './HoverLink'
import { getSnapshotDocument, useSnapshotDocuments } from './useSnapshotDocuments'

type ViewDocumentDetailsTableCellProps = {
  value: Row<CellData>
}

type CellData = Partial<{
  spec: Spec
  snapshotHasErrors: boolean
  snapshotPackageKey: PackageKey
  snapshotVersionKey: VersionKey
}>

export const ViewDocumentDetailsTableCell: FC<ViewDocumentDetailsTableCellProps> = ({
  value: { original: { spec }, parentRow },
}) => {
  const { snapshotHasErrors, snapshotPackageKey, snapshotVersionKey } = parentRow?.original ?? {}

  if (!spec || !snapshotHasErrors || !snapshotPackageKey || !snapshotVersionKey) {
    return null
  }

  return <ViewDocumentDetailsLink specKey={spec.key} packageKey={snapshotPackageKey} versionKey={snapshotVersionKey} />
}

ViewDocumentDetailsTableCell.displayName = 'ViewDocumentDetailsTableCell'

type ViewDocumentDetailsLinkProps = {
  specKey: SpecKey
  packageKey: PackageKey
  versionKey: VersionKey
}

const ViewDocumentDetailsLink: FC<ViewDocumentDetailsLinkProps> = memo<ViewDocumentDetailsLinkProps>(({
  specKey,
  packageKey,
  versionKey,
}) => {
  const documents = useSnapshotDocuments({ packageKey: packageKey, versionKey: versionKey })
  const { showDocumentNotificationsDialog } = useEventBus()

  const snapshotDocument = getSnapshotDocument(documents, specKey)
  if (!snapshotDocument?.hasErrors) {
    return null
  }

  return (
    <HoverLink
      label="View Details"
      onClick={() =>
        showDocumentNotificationsDialog({
          packageKey: packageKey,
          versionKey: versionKey,
          documents: documents,
          documentId: snapshotDocument.slug,
          documentTitle: snapshotDocument.title,
        })}
      data-testid="ViewDetailsButton"
    />
  )
})

ViewDocumentDetailsLink.displayName = 'ViewDocumentDetailsLink'
