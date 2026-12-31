import { useQuery } from '@tanstack/react-query'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { toRoles } from '@netcracker/qubership-apihub-ui-shared/hooks/user-roles/useRoles'
import type { Roles, RolesDto } from '@netcracker/qubership-apihub-ui-shared/types/roles'
import type { IsLoading } from '@netcracker/qubership-apihub-ui-shared/utils/aliases'

import { LIBRARIES_API_BASE_PATH, portalRequestJson } from '@portal/utils/requests'

import { catalogRolesQueryKey } from './catalogQueryKeys'

const EMPTY_ROLES: Roles = []

export function useCatalogRoles(catalogItemId: Key, enabled = true): [Roles, IsLoading, Error | null] {
  const { data, isInitialLoading, error } = useQuery<RolesDto, Error, Roles>({
    queryKey: catalogRolesQueryKey(catalogItemId),
    queryFn: ({ signal }) => getCatalogRoles(catalogItemId, signal),
    select: toRoles,
    enabled: !!catalogItemId && enabled,
  })

  return [
    data ?? EMPTY_ROLES,
    isInitialLoading,
    error,
  ]
}

async function getCatalogRoles(catalogItemId: Key, signal?: AbortSignal): Promise<RolesDto> {
  return portalRequestJson<RolesDto>(
    `/catalog/${encodeURIComponent(catalogItemId)}/availableRoles`,
    { method: 'GET' },
    { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true },
    signal,
  )
}
