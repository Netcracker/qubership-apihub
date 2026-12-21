import { useMutation, useQueryClient } from '@tanstack/react-query'

import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import type { DashboardPublication } from '@portal/entities/libraryDashboards'
import { requestJsonWithError } from '@portal/utils/requestJsonWithError'
import { LIBRARIES_API_BASE_PATH } from '@portal/utils/requests'
import { getDashboardApiPath } from '../dashboardPaths'

type PublishDashboardResult = {
  publish: (draft: DashboardPublication) => void
  error: Error | null
  isLoading: boolean
}

export function usePublishDashboard(
  id: string,
  onStart: (buildId: string) => void,
): PublishDashboardResult {
  const client = useQueryClient()
  const { mutate, isLoading, error } = useMutation<{ buildId: string }, Error, DashboardPublication>({
    mutationFn: body =>
      requestJsonWithError<{ buildId: string }>(`${getDashboardApiPath(id)}/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }, { basePath: LIBRARIES_API_BASE_PATH }),
    onSuccess: result => onStart(result.buildId),
    onError: async failure => {
      if (failure instanceof HttpError && failure.code === '3412') {
        await client.invalidateQueries({ queryKey: ['library-dashboard', id] })
      }
    },
    retry: false,
  })
  return { publish: mutate, isLoading: isLoading, error: error }
}
