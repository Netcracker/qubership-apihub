import { useQuery, useQueryClient } from '@tanstack/react-query'
import { libraryQueryKey } from '@portal/routes/root/LibraryPage/libraryQueryKeys'
import { getCatalogError } from '../catalog/catalogErrors'
import { useCatalogBuildStatus } from '../catalog/useCatalogBuildStatus'
import { useInvalidateLibraries } from '../useLibraries'
import { getDashboardVersions } from './api/useDashboardVersions'
import { findPublishedRevision } from './dashboardPublication'

export function useDashboardPublicationStatus(id: string, buildId?: string): { pin?: string; error?: string } {
  const client = useQueryClient()
  const invalidateLibraries = useInvalidateLibraries()
  const build = useCatalogBuildStatus(id, buildId, 'dashboard-publication', value => {
    if (value.buildType !== 'publish-dashboard' || value.dashboardId !== id) {
      throw new Error('This build belongs to another item.')
    }
    return value
  })
  const result = useQuery<string, Error>({
    queryKey: ['dashboard-publication-pin', id, buildId],
    enabled: build.data?.status === 'complete',
    cacheTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const revisions = await getDashboardVersions(id, { name: build.data!.version }, signal)
      const pin = findPublishedRevision(buildId!, revisions)
      await Promise.all([
        client.invalidateQueries({ queryKey: ['library-dashboard', id] }),
        client.invalidateQueries({ queryKey: [...libraryQueryKey(id), 'activity'] }),
        invalidateLibraries(),
      ])
      return pin
    },
  })
  return {
    pin: result.data,
    error: (build.error ? getCatalogError(build.error) : undefined) ??
      (result.error ? getCatalogError(result.error) : undefined) ??
      (build.data?.status === 'error' ? build.data.message || 'Publication failed.' : undefined),
  }
}
