import { useMutation, type UseQueryResult } from '@tanstack/react-query'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import {
  type LibraryBuildStatusDto,
  LibraryErrorCodes,
  type LibraryVersionImportDto,
  type LibraryVersionImportResponseDto,
} from '@portal/entities/libraries'
import { useCatalogBuildStatus } from '@portal/routes/root/catalog/useCatalogBuildStatus'
import { libraryQueryKey } from '@portal/routes/root/LibraryPage/libraryQueryKeys'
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
  return useCatalogBuildStatus(libraryId, buildId, [...libraryQueryKey(libraryId), 'publication', buildId], build => {
    if (build.buildType === 'publish-dashboard' || build.libraryId !== libraryId) {
      throw new Error('Unexpected library build.')
    }
    return build
  })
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
