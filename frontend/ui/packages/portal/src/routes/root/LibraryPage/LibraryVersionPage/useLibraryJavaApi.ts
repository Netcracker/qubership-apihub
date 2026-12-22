import { useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

import { libraryQueryKey } from '@portal/routes/root/LibraryPage/libraryQueryKeys'

import { useInvalidateLibraryChanges } from './useLibraryChanges'
import { useInvalidateLibraryClasses } from './useLibraryClasses'

type InvalidateLibraryJavaApi = (libraryId: Key) => Promise<void>

export function useInvalidateLibraryJavaApi(): InvalidateLibraryJavaApi {
  const queryClient = useQueryClient()
  const invalidateLibraryChanges = useInvalidateLibraryChanges()
  const invalidateLibraryClasses = useInvalidateLibraryClasses()
  return useCallback(async libraryId => {
    const classQueryKey = [...libraryQueryKey(libraryId), 'class']
    // Remove inactive entries first: refetchOnMount is off, so a cache that only went stale would be shown again
    queryClient.removeQueries({ queryKey: classQueryKey, type: 'inactive' })
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: classQueryKey }),
      invalidateLibraryChanges(libraryId),
      invalidateLibraryClasses(libraryId),
    ])
  }, [queryClient, invalidateLibraryChanges, invalidateLibraryClasses])
}
