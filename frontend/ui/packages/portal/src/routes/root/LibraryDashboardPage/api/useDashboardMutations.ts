import { useMutation, useQueryClient } from '@tanstack/react-query'

import type { DashboardCreateDto, DashboardDto } from '@portal/entities/libraryDashboards'
import { requestJsonWithError, requestVoidWithError } from '@portal/utils/requestJsonWithError'
import { LIBRARIES_API_BASE_PATH } from '@portal/utils/requests'
import { CATALOG_ACTIVITY_QUERY_KEY } from '../../catalog/useCatalogActivity'
import { CATALOG_MEMBERS_QUERY_KEY } from '../../catalog/useCatalogMembers'
import { CATALOG_ROLES_QUERY_KEY } from '../../catalog/useCatalogRoles'
import { useInvalidateLibraries } from '../../useLibraries'
import { getDashboardApiPath } from '../dashboardPaths'

type UpdateDashboard = Partial<Pick<DashboardDto, 'name' | 'description' | 'defaultRole'>>
const options = { basePath: LIBRARIES_API_BASE_PATH }

export function useCreateDashboard(): {
  createDashboard: (body: DashboardCreateDto) => void
  dashboard?: DashboardDto
  error: Error | null
  isLoading: boolean
} {
  const invalidate = useInvalidateLibraries()
  const { mutate, data, error, isLoading } = useMutation<DashboardDto, Error, DashboardCreateDto>({
    mutationFn: body =>
      requestJsonWithError<DashboardDto>('/dashboards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }, options),
    onSuccess: invalidate,
  })
  return { createDashboard: mutate, dashboard: data, error: error, isLoading: isLoading }
}

type DashboardMutationsResult = {
  save: (patch: UpdateDashboard, onSuccess: () => void) => void
  remove: () => void
  isLoading: boolean
  deleted: boolean
  error: Error | null
}

export function useDashboardMutations(
  id: string,
): DashboardMutationsResult {
  const client = useQueryClient()
  const invalidate = useInvalidateLibraries()
  const path = getDashboardApiPath(id)
  const queryKey = ['library-dashboard', id]
  const update = useMutation<DashboardDto, Error, UpdateDashboard>({
    mutationFn: body =>
      requestJsonWithError<DashboardDto>(path, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }, options),
    onSuccess: async () => {
      await Promise.all([
        invalidate(),
        client.invalidateQueries({ queryKey: queryKey, exact: true }),
        client.invalidateQueries({ queryKey: [CATALOG_ACTIVITY_QUERY_KEY, id] }),
        client.invalidateQueries({ queryKey: [CATALOG_ROLES_QUERY_KEY, id] }),
      ])
    },
  })
  const deletion = useMutation<void, Error>({
    mutationFn: () => requestVoidWithError(path, { method: 'DELETE' }, options),
    onSuccess: async () => {
      await invalidate()
      for (
        const key of [queryKey, [CATALOG_MEMBERS_QUERY_KEY, id], [CATALOG_ROLES_QUERY_KEY, id], [
          CATALOG_ACTIVITY_QUERY_KEY,
          id,
        ]]
      ) {
        client.removeQueries({ queryKey: key, type: 'inactive' })
      }
    },
  })
  return {
    save: (patch, onSuccess) => {
      deletion.reset()
      update.mutate(patch, { onSuccess: onSuccess })
    },
    remove: () => {
      update.reset()
      deletion.mutate()
    },
    isLoading: update.isLoading || deletion.isLoading,
    deleted: deletion.isSuccess,
    error: deletion.error ?? update.error,
  }
}
