import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import { CatalogErrorCodes } from './catalogErrorCodes'
import { getCatalogError } from './catalogErrors'

beforeEach(() => jest.clearAllMocks())

test.each([new Error('Network failed'), new HttpError('Unknown conflict', '9999', 409)])(
  'preserves the original message for %s',
  error => {
    expect(getCatalogError(error)).toBe(error.message)
  },
)

test('keeps the server error message when missing content is reported with HTTP 500', () => {
  const error = new HttpError('Comparison unavailable', CatalogErrorCodes.CONTENT_MISSING, 500)
  expect(getCatalogError(error, 'comparison')).toBe(error.message)
})

// Missing content has different recovery actions depending on the request.
test.each(
  [
    ['3004', 'metadata', 'alias'],
    ['3402', 'metadata', 'dependencies'],
    ['3410', 'metadata', 'revision'],
    ['3411', 'metadata', 'referenced'],
    ['3412', 'metadata', 'retry'],
    ['3413', 'jdeps', 'report'],
    ['3413', 'comparison', 'comparison'],
    ['3413', 'class', 'all classes'],
    ['3413', 'metadata', 'Original'],
  ] as const,
)('explains %s for %s', (code, endpoint, message) => {
  expect(
    getCatalogError(
      new HttpError('Original', code, code === '3004' || code === '3411' || code === '3412' ? 409 : 404),
      endpoint,
    ),
  ).toContain(message)
})
