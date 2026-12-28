import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

import { LibraryBuildStatuses } from '@portal/entities/libraries'
import { useShowErrorNotification } from '@portal/routes/root/BasePage/Notification'

import { getCatalogError } from '../catalog/catalogErrors'
import { dashboardPublicationPinQueryKey, dashboardPublicationQueryKey } from '../catalog/catalogQueryKeys'
import { useInvalidateCatalogActivity } from '../catalog/useCatalogActivity'
import { useCatalogBuildStatus } from '../catalog/useCatalogBuildStatus'
import { useInvalidateLibraries } from '../useLibraries'
import { useInvalidateDashboard } from './api/useDashboard'
import { getDashboardVersions } from './api/useDashboardVersions'
import { findPublishedRevision } from './dashboardPublication'

export function useDashboardPublicationStatus(id: Key, buildId?: string): { pin?: string; error?: string } {
  const invalidateDashboard = useInvalidateDashboard()
  const invalidateActivity = useInvalidateCatalogActivity()
  const invalidateLibraries = useInvalidateLibraries()
  const showErrorNotification = useShowErrorNotification()
  const mounted = useRef(false)
  const handledBuilds = useRef(new Set<string>())
  const [completedBuildId, setCompletedBuildId] = useState<string>()

  const build = useCatalogBuildStatus(id, buildId, dashboardPublicationQueryKey(id, buildId), value => {
    if (value.buildType !== 'publish-dashboard' || value.dashboardId !== id) {
      throw new Error('This build belongs to another item.')
    }
    return value
  })
  const completedBuild = build.data?.status === LibraryBuildStatuses.COMPLETE ? build.data : undefined
  const result = useQuery<string, Error>({
    queryKey: dashboardPublicationPinQueryKey(id, buildId),
    enabled: !!id && !!buildId && !!completedBuild,
    cacheTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      if (!completedBuild) {
        throw new Error('The publication build has not completed.')
      }
      const revisions = await getDashboardVersions(id, { name: completedBuild.version }, signal)
      return findPublishedRevision(completedBuild.buildId, revisions)
    },
  })
  const pin = result.data

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    if (!buildId || !pin || handledBuilds.current.has(buildId)) {
      return
    }
    handledBuilds.current.add(buildId)

    const finishPublication = async (): Promise<void> => {
      try {
        await Promise.all([invalidateDashboard(id), invalidateActivity(id), invalidateLibraries()])
      } catch (error) {
        if (mounted.current) {
          showErrorNotification({
            message: error instanceof Error ? error.message : 'Unable to refresh the dashboard',
          })
        }
      } finally {
        if (mounted.current) {
          setCompletedBuildId(buildId)
        }
      }
    }
    void finishPublication()
  }, [id, buildId, pin, invalidateDashboard, invalidateActivity, invalidateLibraries, showErrorNotification])

  return {
    pin: !!buildId && completedBuildId === buildId ? pin : undefined,
    error: (build.error ? getCatalogError(build.error) : undefined) ??
      (result.error ? getCatalogError(result.error) : undefined) ??
      (build.data?.status === LibraryBuildStatuses.ERROR ? build.data.message || 'Publication failed.' : undefined),
  }
}
