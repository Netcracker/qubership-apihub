import { QueryClient, type QueryKey, QueryObserver } from '@tanstack/react-query'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

import { removeDeletedLibraryQueries } from './useLibrary'

jest.mock('@portal/utils/requests', () => ({
  LIBRARIES_API_BASE_PATH: '/libraries-backend/api/v1',
  portalRequestJson: jest.fn(),
  portalRequestVoid: jest.fn(),
}))
jest.mock('./useLibraries', () => ({ useInvalidateLibraries: jest.fn() }))
jest.mock('@netcracker/qubership-apihub-api-doc-viewer', () => ({}))
jest.mock('@portal/routes/root/BasePage/Notification', () => ({}))

test('removes all active and inactive queries for the deleted library and preserves another library', () => {
  const client = new QueryClient({ defaultOptions: { queries: { refetchOnMount: false } } })
  const deletedKeys = getLibraryQueryKeys('w.deleted')
  const otherKeys = getLibraryQueryKeys('w.other')
  const unsubscribe: (() => void)[] = []
  try {
    for (const queryKey of [...deletedKeys, ...otherKeys]) {
      client.setQueryData(queryKey, { cached: true })
      const observer = new QueryObserver(client, { queryKey: queryKey, staleTime: Infinity })
      unsubscribe.push(observer.subscribe(() => undefined))
      client.setQueryData([...queryKey, 'inactive'], { cached: true })
    }

    removeDeletedLibraryQueries(client, 'w.deleted')

    for (const queryKey of deletedKeys) {
      expect(client.getQueryCache().findAll({ queryKey }).map(query => query.queryKey)).toEqual([])
    }
    for (const queryKey of otherKeys) {
      expect(client.getQueryData(queryKey)).toEqual({ cached: true })
      expect(client.getQueryData([...queryKey, 'inactive'])).toEqual({ cached: true })
    }
  } finally {
    unsubscribe.forEach(stop => stop())
    client.clear()
  }
})

function getLibraryQueryKeys(libraryId: Key): QueryKey[] {
  return [
    ['library', libraryId],
    ['library-versions', libraryId],
    ['library-version', libraryId, '1.0'],
    ['library-version', libraryId, '2.0'],
    ['library-available-versions', libraryId, '1'],
    ['library-available-versions', libraryId, '2'],
    ['library-classes', libraryId, '1.0', 'pages', '', []],
    ['library-class', libraryId, '1.0', 'Example'],
    ['library-class-changes', libraryId, '2.0', 'Example', 'w.previous', '1.0'],
    ['library-changes', libraryId, '2.0', 'w.previous', '1.0'],
    ['library-changes-summary', libraryId, '2.0', 'w.previous', '1.0'],
    ['library-members-query-key', libraryId],
    ['available-roles-for-library-query-key', libraryId],
    ['library-version-publication-status', libraryId, 'build-1'],
    ['library-version-publication-status', libraryId, 'build-2'],
  ]
}
