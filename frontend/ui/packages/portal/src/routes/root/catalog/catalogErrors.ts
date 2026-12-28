import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import { CatalogErrorCodes } from './catalogErrorCodes'

type CatalogErrorEndpoint = 'metadata' | 'comparison' | 'jdeps' | 'class'

export function getCatalogError(
  error: Error,
  endpoint: CatalogErrorEndpoint = 'metadata',
): string {
  if (!(error instanceof HttpError)) {
    return error.message
  }
  switch (error.code) {
    case CatalogErrorCodes.CATALOG_ID_CONFLICT:
      return 'This catalog ID is already in use. Choose another alias.'
    case CatalogErrorCodes.DEPENDENCIES_UNAVAILABLE:
      return 'Some dependencies are unavailable.'
    case CatalogErrorCodes.REVISION_UNAVAILABLE:
      return 'This revision is unavailable. Select another revision.'
    case CatalogErrorCodes.ITEM_REFERENCED:
      return 'This item is referenced by a dashboard or pending publication. Remove the reference before deleting it.'
    case CatalogErrorCodes.PUBLICATION_CONFLICT:
      return 'The dashboard changed during publication. Review the latest revisions and retry.'
    case CatalogErrorCodes.CONTENT_MISSING:
      if (error.status !== 404) {
        break
      }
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
