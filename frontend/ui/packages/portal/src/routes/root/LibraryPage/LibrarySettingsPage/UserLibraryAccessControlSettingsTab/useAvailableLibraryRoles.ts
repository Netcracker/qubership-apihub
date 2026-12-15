import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { toRoles } from '@netcracker/qubership-apihub-ui-shared/hooks/user-roles/useRoles'
import type { Roles, RolesDto } from '@netcracker/qubership-apihub-ui-shared/types/roles'
import type { IsLoading } from '@netcracker/qubership-apihub-ui-shared/utils/aliases'

import { LIBRARIES_API_BASE_PATH, portalRequestJson } from '@portal/utils/requests'

export const AVAILABLE_ROLES_FOR_LIBRARY_QUERY_KEY = 'available-roles-for-library-query-key'

export function useAvailableLibraryRoles(libraryId: Key, enabled = true): [Roles, IsLoading, Error | null] {
  const { data, isInitialLoading, error } = useQuery<RolesDto, Error, Roles>({
    queryKey: [AVAILABLE_ROLES_FOR_LIBRARY_QUERY_KEY, libraryId],
    queryFn: () => getAvailableLibraryRoles(libraryId),
    select: toRoles,
    enabled: !!libraryId && enabled,
  })

  return [
    useMemo(() => data ?? [], [data]),
    isInitialLoading,
    error,
  ]
}

async function getAvailableLibraryRoles(libraryId: Key): Promise<RolesDto> {
  return portalRequestJson<RolesDto>(
    `/libraries/${encodeURIComponent(libraryId)}/availableRoles`,
    { method: 'GET' },
    { basePath: LIBRARIES_API_BASE_PATH },
  )
}
