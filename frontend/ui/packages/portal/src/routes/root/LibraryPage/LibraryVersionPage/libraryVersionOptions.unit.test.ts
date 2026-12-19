import {
  DRAFT_VERSION_STATUS,
  RELEASE_VERSION_STATUS,
} from '@netcracker/qubership-apihub-ui-shared/entities/version-status'

import type { LibraryVersion } from '@portal/entities/libraries'

import { selectLibraryVersions, toLibraryVersionOption } from './libraryVersionOptions'

const versions: LibraryVersion[] = [
  {
    libraryId: 'lib',
    version: '1.2',
    status: RELEASE_VERSION_STATUS,
    labels: ['Stable'],
    createdBy: { type: 'user', id: 'alice', name: 'Alice', email: 'alice@example.com', avatarUrl: '' },
    createdAt: '2026-10-02T00:00:00Z',
  },
  {
    createdBy: { type: 'user', id: 'alice' },
    libraryId: 'lib',
    version: '1.10',
    status: RELEASE_VERSION_STATUS,
    labels: [],
  },
  {
    createdBy: { type: 'user', id: 'alice' },
    libraryId: 'lib',
    version: '3',
    status: DRAFT_VERSION_STATUS,
    labels: [],
    createdAt: '2026-10-01T00:00:00Z',
  },
  {
    createdBy: { type: 'user', id: 'alice' },
    libraryId: 'lib',
    version: '2',
    status: DRAFT_VERSION_STATUS,
    labels: [],
    createdAt: '2026-10-02T00:00:00Z',
  },
  {
    createdBy: { type: 'user', id: 'alice' },
    libraryId: 'lib',
    version: '4',
    status: DRAFT_VERSION_STATUS,
    labels: [],
  },
]

describe('library version options', () => {
  // Status limits the results before case-insensitive matching against version numbers and labels.
  test('filters by status and searches versions and labels without case sensitivity', () => {
    expect(selectLibraryVersions(versions, RELEASE_VERSION_STATUS, 'sTaBlE')).toEqual([versions[0]])
    expect(selectLibraryVersions(versions, RELEASE_VERSION_STATUS, '1.10')).toEqual([versions[1]])
    expect(selectLibraryVersions(versions, DRAFT_VERSION_STATUS, 'Stable')).toEqual([])
  })

  // Releases use numeric version order; drafts use publication date with undated entries last.
  // Sorting preserves the input order in the source array.
  test('sorts releases by descending version and drafts by newest publication with undated drafts last', () => {
    expect(selectLibraryVersions(versions, RELEASE_VERSION_STATUS, '').map(item => item.version)).toEqual([
      '1.10',
      '1.2',
    ])
    expect(selectLibraryVersions(versions, DRAFT_VERSION_STATUS, '').map(item => item.version)).toEqual(['2', '3', '4'])
    expect(versions.map(item => item.version)).toEqual(['1.2', '1.10', '3', '2', '4'])
  })
})

// Version options retain all principal fields for both user and API key publishers.
test.each(
  [
    ['user', { type: 'user', id: 'alice', name: 'Alice', email: 'alice@example.com', avatarUrl: '' }],
    ['API key', { type: 'apiKey', id: 'key', name: 'Importer' }],
  ] as const,
)('preserves the %s publishing principal', (_case, createdBy) => {
  expect(toLibraryVersionOption({ ...versions[0], createdBy }).createdBy).toEqual(createdBy)
})
