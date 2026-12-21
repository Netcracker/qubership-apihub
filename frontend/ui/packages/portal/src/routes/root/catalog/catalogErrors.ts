import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

export function getCatalogError(
  error: Error,
  endpoint: 'metadata' | 'comparison' | 'jdeps' | 'class' = 'metadata',
): string {
  if (!(error instanceof HttpError)) {
    return error.message
  }
  switch (error.code) {
    case '3004':
      return 'This catalog ID is already in use. Choose another alias.'
    case '3402':
      return 'Some dependencies are unavailable.'
    case '3410':
      return 'This revision is unavailable. Select another revision.'
    case '3411':
      return 'This item is referenced by a dashboard or pending publication. Remove the reference before deleting it.'
    case '3412':
      return 'The dashboard changed during publication. Review the latest revisions and retry.'
    case '3413':
      if (endpoint === 'comparison') {
        return 'No comparison for this revision.'
      }
      if (endpoint === 'jdeps') {
        return 'No jdeps report for this revision.'
      }
      if (endpoint === 'class') {
        return 'Class unavailable. Try showing all classes.'
      }
  }
  return error.message
}
