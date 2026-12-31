import {
  READ_PERMISSION,
  USER_ACCESS_MANAGEMENT_PERMISSION,
} from '@netcracker/qubership-apihub-ui-shared/entities/package-permissions'

import type { MavenLibraryDto } from '@portal/entities/libraries'
import { useSidebarItems } from './useSidebarItems'

const library: MavenLibraryDto = {
  libraryId: 'workspace.library',
  alias: 'library',
  name: 'Library',
  language: 'java',
  repository: 'releases',
  coordinates: { groupId: 'group', artifactId: 'artifact' },
  coordinatesKey: 'group:artifact',
  isFavorite: false,
}

test('shows only General and Library Versions without access management permission', () => {
  const items = useSidebarItems({ ...library, permissions: [READ_PERMISSION] })
  expect(items.map(item => item.label)).toEqual(['General', 'Library Versions'])
})

test('includes User Access Control with access management permission', () => {
  const items = useSidebarItems({ ...library, permissions: [USER_ACCESS_MANAGEMENT_PERMISSION] })
  expect(items.map(item => item.label)).toEqual(['General', 'Library Versions', 'User Access Control'])
})
