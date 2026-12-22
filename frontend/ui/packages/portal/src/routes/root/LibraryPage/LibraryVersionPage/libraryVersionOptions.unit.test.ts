import { RELEASE_VERSION_STATUS } from '@netcracker/qubership-apihub-ui-shared/entities/version-status'

import type { LibraryVersion } from '@portal/entities/libraries'

import { toLibraryVersionOption } from './libraryVersionOptions'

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
