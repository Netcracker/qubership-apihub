import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import { CatalogErrorCodes } from '../catalog/catalogErrorCodes'
import { isMissingDashboardContent } from './dashboardErrors'

beforeEach(() => jest.clearAllMocks())

// A missing optional report can start empty. A failed revision read must block republishing.
test.each(
  [
    [404, CatalogErrorCodes.CONTENT_MISSING, true],
    [404, CatalogErrorCodes.REVISION_UNAVAILABLE, false],
    [500, CatalogErrorCodes.CONTENT_MISSING, false],
  ] as const,
)('handles report response %i / %s as missing: %s', (status, code, expected) => {
  expect(isMissingDashboardContent(new HttpError('Missing', code, status))).toBe(expected)
})
