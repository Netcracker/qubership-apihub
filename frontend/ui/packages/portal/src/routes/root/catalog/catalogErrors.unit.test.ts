import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'
import { getCatalogError } from './catalogErrors'

test.each([new Error('Network failed'), new HttpError('Unknown conflict', '9999', 409)])(
  'preserves the original message for %s',
  error => {
    expect(getCatalogError(error)).toBe(error.message)
  },
)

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
