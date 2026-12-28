import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import { EMPTY_VERSION_KEY } from '@portal/entities/keys'
import { LibraryErrorCodes } from '@portal/entities/libraries'
import {
  findExactRegistryVersion,
  getPublishErrorField,
  isInvalidPublishPredecessor,
  NO_PREVIOUS_VERSION,
  toPublishLibraryVersionRequest,
} from './libraryPublicationForm'

test.each([
  [LibraryErrorCodes.VERSION_ALREADY_EXISTS, 'version'],
  [LibraryErrorCodes.VERSION_NOT_FOUND_IN_REGISTRY, 'version'],
  [LibraryErrorCodes.PREVIOUS_VERSION_NOT_FOUND, 'previousVersion'],
  ['unknown', undefined],
])('maps publish error %s to its editable field', (code, field) => {
  expect(getPublishErrorField(new HttpError('Publish failed', code, 400))).toBe(field)
})

test('blocks a release with a draft predecessor', () => {
  expect(isInvalidPublishPredecessor('release', '1.0', 'draft')).toBe(true)
  expect(isInvalidPublishPredecessor('draft', '1.0', 'draft')).toBe(false)
  expect(isInvalidPublishPredecessor(undefined, '1.0', 'draft')).toBe(false)
})

test('sends the empty version key for no predecessor', () => {
  const value = { version: '2.0', status: 'release' as const, previousVersion: NO_PREVIOUS_VERSION, labels: [] }
  expect(toPublishLibraryVersionRequest(value)).toEqual({ ...value, previousVersion: EMPTY_VERSION_KEY })
})

test('accepts an exact trimmed registry version on blur', () => {
  expect(findExactRegistryVersion(['1.0', '1.01'], ' 1.0 ')).toBe('1.0')
  expect(findExactRegistryVersion(['1.01'], '1.0')).toBeUndefined()
})
