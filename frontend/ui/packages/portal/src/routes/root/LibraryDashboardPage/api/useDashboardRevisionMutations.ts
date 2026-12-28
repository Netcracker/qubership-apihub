import { useMutation } from '@tanstack/react-query'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

import type { DashboardVersionDto } from '@portal/entities/libraryDashboards'
import { LIBRARIES_API_BASE_PATH, portalRequestJson, portalRequestVoid } from '@portal/utils/requests'

import { useInvalidateCatalogActivity } from '../../catalog/useCatalogActivity'
import { useInvalidateLibraries } from '../../useLibraries'
import { getDashboardApiPath, parseDashboardVersion } from '../dashboardPaths'
import type { DashboardRevisionPatch } from '../dashboardRevision'
import { useInvalidateDashboard } from './useDashboard'

type DashboardRevisionMutation = {
  patch?: DashboardRevisionPatch
  onSuccess?: () => void
}

type DashboardRevisionMutationsResult = {
  save: (patch: DashboardRevisionPatch, onSuccess: () => void) => void
  remove: (onSuccess?: () => void) => void
  clearError: () => void
  error: Error | null
  isLoading: boolean
}

export function useDashboardRevisionMutations(
  id: Key,
  pin: string,
): DashboardRevisionMutationsResult {
  const invalidateDashboard = useInvalidateDashboard()
  const invalidateActivity = useInvalidateCatalogActivity()
  const invalidateLibraries = useInvalidateLibraries()
  const { mutate, reset, error, isLoading } = useMutation<void, Error, DashboardRevisionMutation>({
    mutationFn: ({ patch }) => writeRevision(id, pin, patch),
    onSuccess: (_, { onSuccess }) => onSuccess?.(),
    onSettled: async () => {
      await Promise.all([
        invalidateDashboard(id),
        invalidateActivity(id),
        invalidateLibraries(),
      ])
    },
  })
  return {
    save: (patch, onSuccess) => {
      reset()
      mutate({ patch, onSuccess })
    },
    remove: onSuccess => {
      reset()
      mutate({ onSuccess })
    },
    clearError: reset,
    error: error,
    isLoading: isLoading,
  }
}

export async function writeRevision(id: Key, pin: string, patch?: DashboardRevisionPatch): Promise<void> {
  if (!parseDashboardVersion(pin)?.revision) {
    throw new Error('Select an exact revision.')
  }
  const path = getDashboardApiPath(id, pin)
  const options = { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true }
  if (patch) {
    await portalRequestJson<DashboardVersionDto>(path, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }, options)
  } else {
    await portalRequestVoid(path, { method: 'DELETE' }, options)
  }
}
