import {
  MANAGE_DRAFT_VERSION_PERMISSION,
  MANAGE_RELEASE_VERSION_PERMISSION,
  READ_PERMISSION,
} from '@netcracker/qubership-apihub-ui-shared/entities/package-permissions'
import { DRAFT_VERSION_STATUS } from '@netcracker/qubership-apihub-ui-shared/entities/version-status'

import type { MavenLibraryDto } from '@portal/entities/libraries'

import { getManageableVersionStatuses, hasLibraryPermission } from './libraryPermissions'

const library: MavenLibraryDto = {
  libraryId: 'library',
  alias: 'library',
  name: 'Library',
  language: 'java',
  repository: 'repository',
  coordinates: { groupId: 'group', artifactId: 'artifact' },
  coordinatesKey: 'group:artifact',
  parentPackageId: 'parent',
  isFavorite: false,
}

describe('library permissions', () => {
  test('allows no actions when permissions are absent', () => {
    expect(hasLibraryPermission(library, READ_PERMISSION)).toBe(false)
    expect(getManageableVersionStatuses(library)).toEqual([])
  })

  // Granted permissions determine both individual actions and the version statuses available for management.
  test('allows only actions granted by the service', () => {
    const permittedLibrary: MavenLibraryDto = {
      ...library,
      permissions: [READ_PERMISSION, MANAGE_DRAFT_VERSION_PERMISSION],
    }

    expect(hasLibraryPermission(permittedLibrary, READ_PERMISSION)).toBe(true)
    expect(hasLibraryPermission(permittedLibrary, MANAGE_RELEASE_VERSION_PERMISSION)).toBe(false)
    expect(getManageableVersionStatuses(permittedLibrary)).toEqual([DRAFT_VERSION_STATUS])
  })
})
