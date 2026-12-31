import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { toRoles } from '@netcracker/qubership-apihub-ui-shared/hooks/user-roles/useRoles'
import type { Roles, RolesDto } from '@netcracker/qubership-apihub-ui-shared/types/roles'
import type { IsLoading } from '@netcracker/qubership-apihub-ui-shared/utils/aliases'

import { libraryQueryKey } from '@portal/routes/root/LibraryPage/libraryQueryKeys'
import { LIBRARIES_API_BASE_PATH, portalRequestJson } from '@portal/utils/requests'

export function useAvailableLibraryRoles(libraryId: Key, enabled = true): [Roles, IsLoading, Error | null] {
  const { data, isInitialLoading, error } = useQuery<RolesDto, Error, Roles>({
    queryKey: [...libraryQueryKey(libraryId), 'roles'],
    queryFn: ({ signal }) => getAvailableLibraryRoles(libraryId, signal),
    select: toRoles,
    enabled: !!libraryId && enabled,
  })

  return [
    useMemo(() => data ?? [], [data]),
    isInitialLoading,
    error,
  ]
}

async function getAvailableLibraryRoles(libraryId: Key, signal?: AbortSignal): Promise<RolesDto> {
  return portalRequestJson<RolesDto>(
    `/catalog/${encodeURIComponent(libraryId)}/availableRoles`,
    { method: 'GET' },
    { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true },
    signal,
  )
}
