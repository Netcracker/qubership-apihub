import { useMutation, useQuery, type UseQueryResult } from '@tanstack/react-query'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { STATUS_REFETCH_INTERVAL } from '@netcracker/qubership-apihub-ui-shared/utils/requests'
import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import { libraryQueryKey } from '@portal/routes/root/LibraryPage/libraryQueryKeys'
import {
  type LibraryBuildStatusDto,
  LibraryBuildStatuses,
  LibraryErrorCodes,
  type LibraryVersionImportDto,
  type LibraryVersionImportResponseDto,
} from '@portal/entities/libraries'
import { LIBRARIES_API_BASE_PATH, portalRequestJson } from '@portal/utils/requests'

type PublishLibraryVersion = (value: LibraryVersionImportDto) => void

type PublishLibraryVersionResult = {
  publishVersion: PublishLibraryVersion
  isPublishStarting: boolean
  isPublishStartedSuccessfully: boolean
  error: Error | null
  buildId: string | undefined
}

export function usePublishLibraryVersion(libraryId: Key): PublishLibraryVersionResult {
  const { mutate, reset, data, isLoading, isSuccess, error } = useMutation<
    LibraryVersionImportResponseDto,
    Error,
    LibraryVersionImportDto
  >({
    mutationFn: value => publishLibraryVersion(libraryId, value),
  })

  return {
    publishVersion: value => {
      reset()
      mutate(value)
    },
    buildId: data?.buildId,
    isPublishStarting: isLoading,
    isPublishStartedSuccessfully: isSuccess,
    error: error,
  }
}

export function useLibraryBuildStatus(
  libraryId: Key,
  buildId: string | undefined,
): UseQueryResult<LibraryBuildStatusDto, Error> {
  return useQuery<LibraryBuildStatusDto, Error>({
    queryKey: [...libraryQueryKey(libraryId), 'publication', buildId],
    queryFn: ({ signal }) => getLibraryBuildStatus(buildId!, signal),
    enabled: !!buildId,
    cacheTime: 0,
    retry: false,
    refetchInterval: (data, query) => {
      if (query.state.status === 'error') {
        return false
      }
      return data?.status === LibraryBuildStatuses.NOT_STARTED || data?.status === LibraryBuildStatuses.RUNNING
        ? STATUS_REFETCH_INTERVAL
        : false
    },
  })
}

async function getLibraryBuildStatus(buildId: string, signal?: AbortSignal): Promise<LibraryBuildStatusDto> {
  return portalRequestJson<LibraryBuildStatusDto>(
    `/builds/${encodeURIComponent(buildId)}/status`,
    { method: 'GET' },
    { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true },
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
    return await portalRequestJson<LibraryVersionImportResponseDto>(
      `/libraries/${encodeURIComponent(libraryId)}/versions`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(value),
      },
      { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true },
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
