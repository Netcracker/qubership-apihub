import type { PackageVersion } from '@netcracker/qubership-apihub-ui-shared/entities/versions'

import type { LibraryVersion } from '@portal/entities/libraries'
import type { PreviousLibraryVersion } from './javaapi/javaApi'

export function getLibraryComparisonDefaultVersion(
  version: LibraryVersion,
  versions: ReadonlyArray<LibraryVersion>,
  previous: PreviousLibraryVersion,
): LibraryVersion | undefined {
  const libraryId = previous.previousLibraryId ?? version.libraryId
  const previousVersion = previous.previousVersion ?? version.previousVersion
  const candidates = versions.filter(item => libraryId !== version.libraryId || item.version !== version.version)
  return candidates.find(item => item.version === previousVersion) ?? candidates[0]
}

export function toLibraryVersionOption(version: LibraryVersion): PackageVersion {
  return {
    key: version.version,
    status: version.status,
    createdAt: version.createdAt,
    // A library version has no revisions, so its import is also its first publication.
    firstPublishedAt: version.createdAt,
    createdBy: version.createdBy,
    versionLabels: version.labels,
    previousVersion: version.previousVersion,
    latestRevision: true,
  }
}
