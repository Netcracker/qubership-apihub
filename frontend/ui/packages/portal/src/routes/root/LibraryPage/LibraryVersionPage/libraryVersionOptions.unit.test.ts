import { RELEASE_VERSION_STATUS } from '@netcracker/qubership-apihub-ui-shared/entities/version-status'

import type { LibraryVersion } from '@portal/entities/libraries'

import { getPreviousLibraryVersion } from './javaapi/javaApi'
import { getLibraryComparisonDefaultVersion, toLibraryVersionOption } from './libraryVersionOptions'

const version: LibraryVersion = {
  libraryId: 'lib',
  version: '1.2',
  status: RELEASE_VERSION_STATUS,
  labels: ['Stable'],
  createdBy: { type: 'user', id: 'alice' },
}

// Version options retain all principal fields for both user and API key publishers.
test.each(
  [
    ['user', { type: 'user', id: 'alice', name: 'Alice', email: 'alice@example.com', avatarUrl: '' }],
    ['API key', { type: 'apiKey', id: 'key', name: 'Importer' }],
  ] as const,
)('preserves the %s publishing principal', (_case, createdBy) => {
  expect(toLibraryVersionOption({ ...version, createdBy }).createdBy).toEqual(createdBy)
})

const VERSION: LibraryVersion = {
  createdBy: { type: 'user', id: 'alice' },
  libraryId: 'current-library',
  version: '2.0',
  previousVersion: '1.0',
  status: 'release',
  labels: [],
}

const VERSIONS = ['2.0', '1.5', '1.0'].map(version => ({ ...VERSION, version }))

describe('library comparison defaults', () => {
  test.each([
    ['an explicit cross-library version', 'previousLibraryId=other-library&previousVersion=1.5', '1.5'],
    ['the configured previous version', '', '1.0'],
    ['the current version number in another library', 'previousLibraryId=other-library&previousVersion=2.0', '2.0'],
    ['a missing requested version', 'previousVersion=missing', undefined],
    ['the current version in the same library', 'previousVersion=2.0', undefined],
  ])('selects a valid comparison version for %s', (_case, search, expected) => {
    expect(
      getLibraryComparisonDefaultVersion(VERSION, VERSIONS, getPreviousLibraryVersion(new URLSearchParams(search)))
        ?.version,
    ).toBe(expected)
  })

  test('leaves the previous version empty when none was configured or requested', () => {
    expect(getLibraryComparisonDefaultVersion({ ...VERSION, previousVersion: undefined }, VERSIONS, {}))
      .toBeUndefined()
  })

  test('leaves the previous version empty if only the current version is published', () => {
    expect(getLibraryComparisonDefaultVersion(VERSION, [VERSION], {})).toBeUndefined()
  })
})
