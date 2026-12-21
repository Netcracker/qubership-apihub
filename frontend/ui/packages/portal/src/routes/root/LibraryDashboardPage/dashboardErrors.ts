import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

export function isMissingDashboardContent(error: unknown): boolean {
  return error instanceof HttpError && error.status === 404 && error.code === '3413'
}
