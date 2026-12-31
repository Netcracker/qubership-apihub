import { type Package, PRIVATE_PACKAGE_ROLE } from '@netcracker/qubership-apihub-ui-shared/entities/packages'

import type { DashboardCreateDto } from '@portal/entities/libraryDashboards'

type FormValues = Pick<Package, 'name' | 'alias' | 'description' | 'parentGroup' | 'packageVisibility'>

export function toDashboardCreate(value: FormValues, parentId: string): DashboardCreateDto {
  return {
    name: value.name.trim(),
    alias: value.alias.trim(),
    parentPackageId: value.parentGroup || parentId,
    ...(value.description?.trim() && { description: value.description.trim() }),
    ...(value.packageVisibility && { defaultRole: PRIVATE_PACKAGE_ROLE }),
  }
}
