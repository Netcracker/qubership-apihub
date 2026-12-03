import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { STATUS_REFETCH_INTERVAL } from '@netcracker/qubership-apihub-ui-shared/utils/requests'
import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import {
  type LibraryBuildStatusDto,
  LibraryBuildStatuses,
  LibraryErrorCodes,
  type LibraryVersionImportDto,
  type LibraryVersionImportResponseDto,
} from '@portal/entities/libraries'
import { useShowSuccessNotification } from '@portal/routes/root/BasePage/Notification'
import { useInvalidateLibraryJavaApi } from '@portal/routes/root/LibraryPage/LibraryVersionPage/useLibraryJavaApi'
import { requestJsonWithError } from '@portal/utils/requestJsonWithError'
import { LIBRARIES_API_BASE_PATH } from '@portal/utils/requests'
import { useInvalidateLibraryVersions } from './useLibraryVersions'

type PublishLibraryVersion = (value: LibraryVersionImportDto) => void

type PublishLibraryVersionResult = {
  publishVersion: PublishLibraryVersion
  isPublishStarting: boolean
  isPublishStartedSuccessfully: boolean
  error: Error | null
  buildId: string | undefined
}

export function usePublishLibraryVersion(libraryId: Key): PublishLibraryVersionResult {
  const { mutate, data, isLoading, isSuccess, error } = useMutation<
    LibraryVersionImportResponseDto,
    Error,
    LibraryVersionImportDto
  >({
    mutationFn: value => publishLibraryVersion(libraryId, value),
  })

  return {
    publishVersion: mutate,
    buildId: data?.buildId,
    isPublishStarting: isLoading,
    isPublishStartedSuccessfully: isSuccess,
    error: error,
  }
}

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
  const handledBuilds = useRef(new Set<string>())
  const [completedBuildId, setCompletedBuildId] = useState<string>()
  const { data, isError, error } = useQuery<LibraryBuildStatusDto, Error>({
    queryKey: ['library-version-publication-status', libraryId, buildId],
    queryFn: ({ signal }) => getLibraryBuildStatus(buildId!, signal),
    enabled: !!buildId,
    cacheTime: 0,
    retry: false,
    refetchInterval: (data, query) => {
      if (query.state.status === 'error') return false
      return data?.status === LibraryBuildStatuses.NOT_STARTED || data?.status === LibraryBuildStatuses.RUNNING
        ? STATUS_REFETCH_INTERVAL
        : false
    },
  })
  const isBuildComplete = data?.status === LibraryBuildStatuses.COMPLETE
  const isBuildError = data?.status === LibraryBuildStatuses.ERROR
  const isPublishError = !!buildId && (isBuildError || isError)
  const isPublished = !!buildId && completedBuildId === buildId && !isPublishError

  useEffect(() => {
    if (!buildId || !isBuildComplete || isPublishError || handledBuilds.current.has(buildId)) return
    handledBuilds.current.add(buildId)

    const finishPublication = async (): Promise<void> => {
      await Promise.all([invalidateVersions(), invalidateLibraryJavaApi(libraryId)])
      showSuccessNotification({ message: 'Library version has been saved' })
      setCompletedBuildId(buildId)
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
  ])

  const isPublishing = !!buildId && !isPublished && !isPublishError
  const publicationError = isBuildError
    ? new Error(data.message || 'The library version build failed')
    : error
  return [isPublishing, isPublished, isPublishError, publicationError, isPublished ? data?.version : undefined]
}

async function getLibraryBuildStatus(buildId: string, signal?: AbortSignal): Promise<LibraryBuildStatusDto> {
  return requestJsonWithError<LibraryBuildStatusDto>(
    `/builds/${encodeURIComponent(buildId)}/status`,
    { method: 'GET' },
    { basePath: LIBRARIES_API_BASE_PATH },
    signal,
  )
}

// Like Create, the dialog shows request errors itself (field errors, or its Alert), so the request reports none:
// the service answers 3103 with a 404, which the default handling would turn into a full error page
async function publishLibraryVersion(
  libraryId: Key,
  value: LibraryVersionImportDto,
): Promise<LibraryVersionImportResponseDto> {
  try {
    return await requestJsonWithError<LibraryVersionImportResponseDto>(
      `/libraries/${encodeURIComponent(libraryId)}/versions`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(value),
      },
      { basePath: LIBRARIES_API_BASE_PATH },
    )
  } catch (error) {
    if (
      error instanceof HttpError && error.status === 409 && error.code === LibraryErrorCodes.IMPORT_ALREADY_RUNNING &&
      error.params?.buildId
    ) {
      return { buildId: error.params.buildId }
    }
    throw error
  }
}
