import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import { CatalogErrorCodes } from '../catalog/catalogErrorCodes'

export function isMissingDashboardContent(error: unknown): boolean {
  return error instanceof HttpError && error.status === 404 && error.code === CatalogErrorCodes.CONTENT_MISSING
}
