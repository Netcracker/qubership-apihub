import { useMutation, useQueryClient } from '@tanstack/react-query'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

import type { DashboardCreateDto, DashboardDto } from '@portal/entities/libraryDashboards'
import { LIBRARIES_API_BASE_PATH, portalRequestJson, portalRequestVoid } from '@portal/utils/requests'

import { catalogRolesQueryKey } from '../../catalog/catalogQueryKeys'
import { invalidateCatalogQueries } from '../../catalog/invalidateCatalogQueries'
import { useInvalidateCatalogActivity } from '../../catalog/useCatalogActivity'
import { useInvalidateLibraries } from '../../useLibraries'
import { getDashboardApiPath } from '../dashboardPaths'
import { removeDeletedDashboardQueries, useInvalidateDashboard } from './useDashboard'

type UpdateDashboard = Partial<Pick<DashboardDto, 'name' | 'description' | 'defaultRole'>>
const options = { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true }

type CreateDashboardResult = {
  createDashboard: (body: DashboardCreateDto) => void
  dashboard?: DashboardDto
  error: Error | null
  isLoading: boolean
  clearError: () => void
}

type DashboardMutationsResult = {
  save: (patch: UpdateDashboard, onSuccess: () => void) => void
  remove: (onSuccess?: () => void) => void
  clearError: () => void
  isLoading: boolean
  deleted: boolean
  error: Error | null
}

export function useCreateDashboard(): CreateDashboardResult {
  const invalidate = useInvalidateLibraries()
  const { mutate, data, error, isLoading, reset } = useMutation<DashboardDto, Error, DashboardCreateDto>({
    mutationFn: body =>
      portalRequestJson<DashboardDto>('/dashboards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }, options),
    onSuccess: invalidate,
  })
  return {
    createDashboard: body => {
      reset()
      mutate(body)
    },
    dashboard: data,
    error: error,
    isLoading: isLoading,
    clearError: reset,
  }
}

export function useDashboardMutations(
  id: Key,
): DashboardMutationsResult {
  const client = useQueryClient()
  const invalidateLibraries = useInvalidateLibraries()
  const invalidateDashboard = useInvalidateDashboard()
  const invalidateActivity = useInvalidateCatalogActivity()
  const path = getDashboardApiPath(id)
  const update = useMutation<DashboardDto, Error, UpdateDashboard>({
    mutationFn: body =>
      portalRequestJson<DashboardDto>(path, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }, options),
    onSuccess: async () => {
      await Promise.all([
        invalidateLibraries(),
        invalidateDashboard(id, { exact: true }),
        invalidateActivity(id),
        invalidateCatalogQueries(client, { queryKey: catalogRolesQueryKey(id) }),
      ])
    },
  })
  const deletion = useMutation<void, Error, (() => void) | undefined>({
    mutationFn: () => portalRequestVoid(path, { method: 'DELETE' }, options),
    onSuccess: async (_, onSuccess) => {
      try {
        onSuccess?.()
      } finally {
        await removeDeletedDashboardQueries(client, id)
        await invalidateLibraries()
      }
    },
  })
  return {
    save: (patch, onSuccess) => {
      deletion.reset()
      update.mutate(patch, { onSuccess: onSuccess })
    },
    remove: onSuccess => {
      update.reset()
      deletion.mutate(onSuccess)
    },
    clearError: () => {
      update.reset()
      deletion.reset()
    },
    isLoading: update.isLoading || deletion.isLoading,
    deleted: deletion.isSuccess,
    error: deletion.error ?? update.error,
  }
}
