import { useMutation, useQueryClient } from '@tanstack/react-query'

import type { DashboardVersionDto } from '@portal/entities/libraryDashboards'
import { requestJsonWithError, requestVoidWithError } from '@portal/utils/requestJsonWithError'
import { LIBRARIES_API_BASE_PATH } from '@portal/utils/requests'
import { CATALOG_ACTIVITY_QUERY_KEY } from '../../catalog/useCatalogActivity'
import { useInvalidateLibraries } from '../../useLibraries'
import { getDashboardApiPath, parseDashboardVersion } from '../dashboardPaths'

type Patch = { status?: DashboardVersionDto['status']; labels?: string[] }

export function getRevisionPatch(
  original: Pick<DashboardVersionDto, 'status' | 'labels'>,
  status: DashboardVersionDto['status'],
  input: readonly string[],
): Patch {
  const labels = input.map(value => value.trim()).filter(Boolean)
  const patch: Patch = {}
  if (status !== original.status) {
    patch.status = status
  }
  if (JSON.stringify(labels) !== JSON.stringify(original.labels ?? [])) {
    patch.labels = labels
  }
  return patch
}

export async function writeRevision(id: string, pin: string, patch?: Patch): Promise<void> {
  if (!parseDashboardVersion(pin)?.revision) {
    throw new Error('Select an exact revision.')
  }
  const path = getDashboardApiPath(id, pin)
  const options = { basePath: LIBRARIES_API_BASE_PATH }
  if (patch) {
    await requestJsonWithError<DashboardVersionDto>(path, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }, options)
  } else {
    await requestVoidWithError(path, { method: 'DELETE' }, options)
  }
}

type DashboardRevisionMutationsResult = {
  save: (patch: Patch, onSuccess: () => void) => void
  remove: () => void
  error: Error | null
  isLoading: boolean
}

export function useDashboardRevisionMutations(
  id: string,
  pin: string,
): DashboardRevisionMutationsResult {
  const client = useQueryClient()
  const invalidateLibraries = useInvalidateLibraries()
  const { mutate, error, isLoading } = useMutation<void, Error, Patch | undefined>({
    mutationFn: patch => writeRevision(id, pin, patch),
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['library-dashboard', id] }),
        client.invalidateQueries({ queryKey: [CATALOG_ACTIVITY_QUERY_KEY, id] }),
        invalidateLibraries(),
      ])
    },
  })
  return {
    save: (patch, onSuccess) => mutate(patch, { onSuccess: onSuccess }),
    remove: () => mutate(undefined),
    error: error,
    isLoading: isLoading,
  }
}
