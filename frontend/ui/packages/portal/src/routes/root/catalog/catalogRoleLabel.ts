import { PRIVATE_PACKAGE_ROLE } from '@netcracker/qubership-apihub-ui-shared/entities/packages'

const DEFAULT_ROLE_LABELS = new Map([
  [PRIVATE_PACKAGE_ROLE, 'Private'],
  ['viewer', 'Viewer'],
  ['editor', 'Editor'],
  ['admin', 'Admin'],
])

export function getCatalogRoleLabel(role: string): string {
  return DEFAULT_ROLE_LABELS.get(role.toLowerCase()) ?? role
}
