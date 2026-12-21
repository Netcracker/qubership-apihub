import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'
import { isMissingDashboardContent } from '../dashboardErrors'

// A missing optional report can start empty. A failed revision read must block republishing.
test.each(
  [
    [404, '3413', true],
    [404, '3410', false],
    [500, '3413', false],
  ] as const,
)('handles report response %i / %s as missing: %s', (status, code, expected) => {
  expect(isMissingDashboardContent(new HttpError('Missing', code, status))).toBe(expected)
})
