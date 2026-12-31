import { useMutation } from '@tanstack/react-query'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import type { DashboardPublication } from '@portal/entities/libraryDashboards'
import { LIBRARIES_API_BASE_PATH, portalRequestJson } from '@portal/utils/requests'

import { CatalogErrorCodes } from '../../catalog/catalogErrorCodes'
import { getDashboardApiPath } from '../dashboardPaths'
import { useInvalidateDashboard } from './useDashboard'

type PublishDashboardResult = {
  publish: (draft: DashboardPublication) => void
  clearError: () => void
  error: Error | null
  isLoading: boolean
}

export function usePublishDashboard(
  id: Key,
  onStart: (buildId: string) => void,
): PublishDashboardResult {
  const invalidateDashboard = useInvalidateDashboard()
  const { mutate, reset, isLoading, error } = useMutation<{ buildId: string }, Error, DashboardPublication>({
    mutationFn: body =>
      portalRequestJson<{ buildId: string }>(`${getDashboardApiPath(id)}/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }, { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true }),
    onSuccess: result => onStart(result.buildId),
    onError: async failure => {
      if (failure instanceof HttpError && failure.code === CatalogErrorCodes.PUBLICATION_CONFLICT) {
        await invalidateDashboard(id)
      }
    },
    retry: false,
  })
  return {
    publish: draft => {
      reset()
      mutate(draft)
    },
    clearError: reset,
    isLoading: isLoading,
    error: error,
  }
}
