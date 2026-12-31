import {
  isPreviousVersionStatusAllowed,
  type VersionStatus,
} from '@netcracker/qubership-apihub-ui-shared/entities/version-status'
import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import { EMPTY_VERSION_KEY } from '@portal/entities/keys'
import { LibraryErrorCodes, type LibraryVersionImportDto } from '@portal/entities/libraries'

export const NO_PREVIOUS_VERSION = 'No previous version'

const LIBRARY_VERSION_ERROR_FIELDS: ReadonlyMap<string, 'version' | 'previousVersion'> = new Map([
  [LibraryErrorCodes.VERSION_ALREADY_EXISTS, 'version'],
  [LibraryErrorCodes.VERSION_NOT_FOUND_IN_REGISTRY, 'version'],
  [LibraryErrorCodes.PREVIOUS_VERSION_NOT_FOUND, 'previousVersion'],
])

export function getPublishErrorField(error: Error | null): 'version' | 'previousVersion' | undefined {
  return error instanceof HttpError ? LIBRARY_VERSION_ERROR_FIELDS.get(error.code) : undefined
}

export function isInvalidPublishPredecessor(
  status: VersionStatus | undefined,
  previousVersion: string | undefined,
  previousStatus: VersionStatus | undefined,
): boolean {
  return status && previousStatus && previousVersion && previousVersion !== NO_PREVIOUS_VERSION
    ? !isPreviousVersionStatusAllowed(status, previousStatus)
    : false
}

export function toPublishLibraryVersionRequest(value: LibraryVersionImportDto): LibraryVersionImportDto {
  return {
    ...value,
    previousVersion: value.previousVersion === NO_PREVIOUS_VERSION ? EMPTY_VERSION_KEY : value.previousVersion,
  }
}

export function findExactRegistryVersion(versions: readonly string[], input: string): string | undefined {
  const version = input.trim()
  return versions.find(candidate => candidate === version)
}
