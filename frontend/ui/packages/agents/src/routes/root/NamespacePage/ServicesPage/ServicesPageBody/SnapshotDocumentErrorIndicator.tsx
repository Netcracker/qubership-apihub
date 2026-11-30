import type { FC } from 'react'

import { DocumentErrorIndicator } from '@netcracker/qubership-apihub-ui-shared/components/ErrorIndicators/DocumentErrorIndicator'
import type { PackageKey, SpecKey } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

import type { VersionKey } from '@agents/entities/keys'
import { useSnapshotDocuments } from './useSnapshotDocuments'

type SnapshotDocumentErrorIndicatorProps = {
  specKey: SpecKey
  snapshotPackageKey: PackageKey
  snapshotVersionKey: VersionKey
}

/**
 * Marks a discovered document when its published copy in the snapshot version has errors. Both carry the file key
 * of the agent.
 */
export const SnapshotDocumentErrorIndicator: FC<SnapshotDocumentErrorIndicatorProps> = ({
  specKey,
  snapshotPackageKey,
  snapshotVersionKey,
}) => {
  const documents = useSnapshotDocuments({
    packageKey: snapshotPackageKey,
    versionKey: snapshotVersionKey,
  })

  return (
    <DocumentErrorIndicator
      hasErrors={documents.some(({ fileId, hasErrors }) => fileId === specKey && (hasErrors ?? false))}
      fontSize="extra-small"
    />
  )
}

SnapshotDocumentErrorIndicator.displayName = 'SnapshotDocumentErrorIndicator'
