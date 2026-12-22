import { QueryClient, type QueryKey, QueryObserver, useQuery, type UseQueryOptions } from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

import type { MavenLibraryDto } from '@portal/entities/libraries'

import { portalRequestJson, portalRequestVoid } from '@portal/utils/requests'
import { removeDeletedLibraryQueries, useDisfavorLibrary, useFavorLibrary, useLibrary } from './useLibrary'

type FavoriteMutation = { mutationFn: (id: string) => Promise<void> }
const mockMutation = jest.fn<object, [FavoriteMutation]>(() => ({}))

jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQuery: jest.fn(),
  useMutation: (options: FavoriteMutation) => mockMutation(options),
  useQueryClient: jest.fn(),
}))

jest.mock('@portal/utils/requests', () => ({
  LIBRARIES_API_BASE_PATH: '/libraries-backend/api/v1',
  portalRequestJson: jest.fn(),
  portalRequestVoid: jest.fn(),
}))
jest.mock('./useLibraries', () => ({ useInvalidateLibraries: jest.fn() }))
jest.mock('@netcracker/qubership-apihub-api-doc-viewer', () => ({}))
jest.mock('@portal/routes/root/BasePage/Notification', () => ({}))

// Favorites use catalog IDs while detail reads still request library permissions.
test('encodes the same library ID for favorites and detail requests', async () => {
  jest.mocked(useQuery).mockReturnValueOnce({ isInitialLoading: false, error: null } as ReturnType<typeof useQuery>)
  renderToStaticMarkup(createElement(() => {
    useLibrary('w/lib')
    useFavorLibrary()
    useDisfavorLibrary()
    return null
  }))
  const options = jest.mocked(useQuery).mock.calls.at(-1)![0] as UseQueryOptions
  const queryFn = options.queryFn as (context: { signal: AbortSignal }) => Promise<unknown>
  await queryFn({ signal: new AbortController().signal })
  expect(portalRequestJson).toHaveBeenCalledWith(
    '/libraries/w%2Flib',
    { method: 'GET' },
    expect.anything(),
    expect.any(AbortSignal),
  )
  for (const [index, method] of ['PUT', 'DELETE'].entries()) {
    const [mutation] = mockMutation.mock.calls[index]
    await mutation.mutationFn('w/lib')
    expect(portalRequestVoid).toHaveBeenCalledWith('/catalog/favorites/w%2Flib', { method: method }, expect.anything())
  }
})

// Deletion removes the library cache entries across active and inactive query families and preserves other libraries.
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
    ['library-activity-history-query-key', libraryId, '', '', 100],
    ['library-activity-history-query-key', libraryId, 'filter', 'create,update', 20],
    ['library-versions', libraryId],
    ['library-versions', libraryId, 'paged', { status: 'release', sortBy: 'version', sortOrder: 'desc', limit: 100 }],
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

// Missing permissions normalize to an empty array; repeated reads preserve the normalized library reference.
test.each(
  [
    ['missing permissions', undefined],
    ['empty permissions', [] as NonNullable<MavenLibraryDto['permissions']>],
  ] as const,
)('normalizes %s while preserving the library reference', (_case, permissions) => {
  const data: MavenLibraryDto = {
    libraryId: 'w.lib',
    alias: 'lib',
    name: 'Library',
    language: 'java',
    repository: 'central',
    coordinates: { groupId: 'org', artifactId: 'example' },
    coordinatesKey: 'org:example',
    isFavorite: false,
    permissions: permissions,
  }
  const client = new QueryClient()
  client.setQueryData(['library', 'w.lib'], data)
  const observer = new QueryObserver<MavenLibraryDto, Error>(client, { queryKey: ['library', 'w.lib'] })
  jest.mocked(useQuery).mockImplementation(options =>
    observer.getOptimisticResult(
      client.defaultQueryOptions(options as UseQueryOptions<MavenLibraryDto, Error>),
    ) as ReturnType<typeof useQuery>,
  )
  const libraries: (MavenLibraryDto | undefined)[] = []
  function Harness(): null {
    libraries.push(useLibrary('w.lib').library)
    return null
  }
  try {
    renderToStaticMarkup(createElement(Harness))
    renderToStaticMarkup(createElement(Harness))
    expect(libraries[0]?.permissions).toEqual([])
    expect(libraries[1]).toBe(libraries[0])
    if (permissions) {
      expect(libraries[0]?.permissions).toBe(permissions)
    }
  } finally {
    jest.mocked(useQuery).mockReset()
    client.clear()
  }
})
