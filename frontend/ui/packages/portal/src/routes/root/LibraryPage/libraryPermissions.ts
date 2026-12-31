import type { PackagePermission } from '@netcracker/qubership-apihub-ui-shared/entities/package-permissions'
import {
  VERSION_STATUS_MANAGE_PERMISSIONS,
  VERSION_STATUSES,
  type VersionStatus,
} from '@netcracker/qubership-apihub-ui-shared/entities/version-status'

import type { MavenLibraryDto } from '@portal/entities/libraries'

// A library carries package permissions; the backend still checks every request
export const NO_VERSION_PERMISSION_HINT = 'You do not have permission to manage versions with this status'

export function hasLibraryPermission(
  library: Pick<MavenLibraryDto, 'permissions'>,
  permission: PackagePermission,
): boolean {
  return !!library.permissions?.includes(permission)
}

// TODO(libraries-backend): The service checks only manage_draft_version for version deletion. Keep the UI's
// status-specific rule (release needs manage_release_version) until the service checks it for release deletion.
export function canManageLibraryVersion(library: Pick<MavenLibraryDto, 'permissions'>, status: VersionStatus): boolean {
  return hasLibraryPermission(library, VERSION_STATUS_MANAGE_PERMISSIONS[status])
}

// the statuses the user may give a version when publishing or editing it
export function getManageableVersionStatuses(library: Pick<MavenLibraryDto, 'permissions'>): VersionStatus[] {
  return VERSION_STATUSES.filter(status => canManageLibraryVersion(library, status))
}
