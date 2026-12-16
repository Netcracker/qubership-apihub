import { useEffect, useRef, useState } from 'react'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

import { LibraryBuildStatuses } from '@portal/entities/libraries'
import { useShowErrorNotification, useShowSuccessNotification } from '@portal/routes/root/BasePage/Notification'
import { useInvalidateLibraryJavaApi } from '@portal/routes/root/LibraryPage/LibraryVersionPage/useLibraryJavaApi'
import { useLibraryBuildStatus } from './api/usePublishLibraryVersion'
import { useInvalidateLibraryVersions } from './useLibraryVersions'

export function useLibraryVersionPublicationStatus(
  libraryId: Key,
  buildId: string | undefined,
): [
  isPublishing: boolean,
  isPublished: boolean,
  isPublishError: boolean,
  error: Error | null,
  version: string | undefined,
] {
  const invalidateVersions = useInvalidateLibraryVersions(libraryId)
  const invalidateLibraryJavaApi = useInvalidateLibraryJavaApi()
  const showSuccessNotification = useShowSuccessNotification()
  const showErrorNotification = useShowErrorNotification()
  const mounted = useRef(false)
  const handledBuilds = useRef(new Set<string>())
  const [completedBuildId, setCompletedBuildId] = useState<string>()
  const { data, isError, error } = useLibraryBuildStatus(libraryId, buildId)
  const isBuildComplete = data?.status === LibraryBuildStatuses.COMPLETE
  const isBuildError = data?.status === LibraryBuildStatuses.ERROR
  const isPublishError = !!buildId && (isBuildError || isError)
  const isPublished = !!buildId && completedBuildId === buildId && !isPublishError

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  useEffect(() => {
    if (!buildId || !isBuildComplete || isPublishError || handledBuilds.current.has(buildId)) {
      return
    }
    handledBuilds.current.add(buildId)

    const finishPublication = async (): Promise<void> => {
      try {
        await Promise.all([invalidateVersions(), invalidateLibraryJavaApi(libraryId)])
        if (mounted.current) {
          showSuccessNotification({ message: 'Library version has been saved' })
        }
      } catch (error) {
        if (mounted.current) {
          showErrorNotification({ message: error instanceof Error ? error.message : 'Unable to refresh library versions' })
        }
      } finally {
        if (mounted.current) {
          setCompletedBuildId(buildId)
        }
      }
    }
    void finishPublication()
  }, [
    libraryId,
    buildId,
    isBuildComplete,
    isPublishError,
    invalidateVersions,
    invalidateLibraryJavaApi,
    showSuccessNotification,
    showErrorNotification,
  ])

  const isPublishing = !!buildId && !isPublished && !isPublishError
  const publicationError = isBuildError
    ? new Error(data.message || 'The library version build failed')
    : error
  return [isPublishing, isPublished, isPublishError, publicationError, isPublished ? data?.version : undefined]
}
