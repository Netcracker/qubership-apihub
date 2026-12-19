import type { LibraryVersion } from '@portal/entities/libraries'

import { getPreviousLibraryVersion } from './javaapi/javaApi'
import { getLibraryComparisonDefaultVersion } from './libraryVersionOptions'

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
  // An explicit valid comparison takes priority; invalid same-library choices fall back to another published version.
  it.each([
    ['an explicit cross-library version', 'previousLibraryId=other-library&previousVersion=1.5', '1.5'],
    ['the configured previous version', '', '1.0'],
    ['the current version number in another library', 'previousLibraryId=other-library&previousVersion=2.0', '2.0'],
    ['a missing requested version', 'previousVersion=missing', '1.5'],
    ['the current version in the same library', 'previousVersion=2.0', '1.5'],
  ])('selects a valid comparison version for %s', (_case, search, expected) => {
    expect(
      getLibraryComparisonDefaultVersion(VERSION, VERSIONS, getPreviousLibraryVersion(new URLSearchParams(search)))
        ?.version,
    ).toBe(expected)
  })

  it('leaves the previous version empty if only the current version is published', () => {
    expect(getLibraryComparisonDefaultVersion(VERSION, [VERSION], {})).toBeUndefined()
  })
})
