import {
  QueryClient,
  type QueryKey,
  QueryObserver,
  useQuery,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { FETCH_ERROR_EVENT } from '@netcracker/qubership-apihub-ui-shared/utils/requests'

import type { MavenLibraryDto } from '@portal/entities/libraries'
import { LIBRARIES_API_BASE_PATH, portalRequestJson, portalRequestVoid } from '@portal/utils/requests'

import {
  removeDeletedLibraryQueries,
  useDeleteLibrary,
  useDisfavorLibrary,
  useFavorLibrary,
  useInvalidateLibrary,
  useLibrary,
} from './useLibrary'

type LibraryMutation = { mutationFn: (id?: string) => Promise<void> }
const mockMutation = jest.fn<object, [LibraryMutation]>(() => ({}))

jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQuery: jest.fn(),
  useMutation: (options: LibraryMutation) => mockMutation(options),
  useQueryClient: jest.fn(),
}))

jest.mock('@portal/utils/requests', () => ({
  LIBRARIES_API_BASE_PATH: '/libraries-backend/api/v1',
  portalRequestJson: jest.fn(),
  portalRequestVoid: jest.fn(),
}))
jest.mock('./useLibraries', () => ({ useInvalidateLibraries: jest.fn() }))
jest.mock('@netcracker/qubership-apihub-api-doc-viewer', () => ({}))
jest.mock('@netcracker/qubership-apihub-ui-shared/utils/security', () => ({
  handleAuthentication: jest.fn(),
  isTokenRefreshed: () => false,
}))
jest.mock('@portal/routes/root/BasePage/Notification', () => ({}))

beforeEach(() => jest.clearAllMocks())

test.each(
  [
    [409, '3411'],
    [500, ''],
  ] as const,
)('keeps library delete errors with HTTP status %s inline', async (status, code) => {
  const client = new QueryClient()
  jest.mocked(useQueryClient).mockReturnValueOnce(client)
  const requests = jest.requireActual<{ portalRequestVoid: typeof portalRequestVoid }>('@portal/utils/requests')
  jest.mocked(portalRequestVoid).mockImplementationOnce(requests.portalRequestVoid)
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
    Response.json({ message: 'Delete failed', code: code, status: status }, { status: status }),
  )
  const dispatch = jest.fn()
  const originalDispatch = Object.getOwnPropertyDescriptor(globalThis, 'dispatchEvent')
  Object.defineProperty(globalThis, 'dispatchEvent', { configurable: true, value: dispatch })
  try {
    renderToStaticMarkup(createElement(() => {
      useDeleteLibrary('w.lib')
      return null
    }))
    const [[{ mutationFn }]] = mockMutation.mock.calls

    await expect(mutationFn('unused')).rejects.toMatchObject({ status: status, message: 'Delete failed' })
    expect(dispatch.mock.calls.filter(([event]) => event.type === FETCH_ERROR_EVENT)).toEqual([])
    expect(portalRequestVoid).toHaveBeenCalledWith(
      '/libraries/w.lib',
      { method: 'DELETE' },
      expect.objectContaining({ suppressGlobalError: true }),
    )
  } finally {
    if (originalDispatch) {
      Object.defineProperty(globalThis, 'dispatchEvent', originalDispatch)
    } else {
      Reflect.deleteProperty(globalThis, 'dispatchEvent')
    }
    fetchMock.mockRestore()
    client.clear()
  }
})

test('evicts inactive metadata before invalidating a library and preserves child queries', async () => {
  const client = new QueryClient()
  const metadataKey = ['library', 'w.lib']
  const activityKey = [...metadataKey, 'activity']
  client.setQueryData(metadataKey, 'cached metadata')
  client.setQueryData(activityKey, 'cached activity')
  const invalidateQueries = jest.spyOn(client, 'invalidateQueries').mockImplementation(async () => {
    expect(client.getQueryData(metadataKey)).toBeUndefined()
  })
  jest.mocked(useQueryClient).mockReturnValueOnce(client)
  let invalidateLibrary!: ReturnType<typeof useInvalidateLibrary>
  renderToStaticMarkup(createElement(() => {
    invalidateLibrary = useInvalidateLibrary()
    return null
  }))
  try {
    await invalidateLibrary('w.lib')
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: metadataKey, exact: true })
    expect(client.getQueryData(activityKey)).toBe('cached activity')
  } finally {
    client.clear()
  }
})

// Favorites use catalog IDs while detail reads still request library permissions.
test('encodes the same library ID for favorites and detail requests', async () => {
  jest.mocked(useQuery).mockReturnValueOnce({ isInitialLoading: false, error: null } as ReturnType<typeof useQuery>)
  renderToStaticMarkup(createElement(() => {
    useLibrary('w/lib+1')
    useFavorLibrary()
    useDisfavorLibrary()
    return null
  }))
  const options = jest.mocked(useQuery).mock.calls.at(-1)![0] as UseQueryOptions
  const queryFn = options.queryFn as (context: { signal: AbortSignal }) => Promise<unknown>
  await queryFn({ signal: new AbortController().signal })
  expect(portalRequestJson).toHaveBeenCalledWith(
    '/libraries/w%2Flib%2B1',
    { method: 'GET' },
    { basePath: LIBRARIES_API_BASE_PATH, ignoreNotFound: true, suppressGlobalError: true },
    expect.any(AbortSignal),
  )
  for (const [index, method] of ['PUT', 'DELETE'].entries()) {
    const [mutation] = mockMutation.mock.calls[index]
    await mutation.mutationFn('w/lib+1')
    expect(portalRequestVoid).toHaveBeenCalledWith(
      '/catalog/favorites/w%2Flib%2B1',
      { method: method },
      expect.anything(),
    )
  }
})

test('keeps deletion errors in the library dialog', async () => {
  renderToStaticMarkup(createElement(() => {
    useDeleteLibrary('w/lib')
    return null
  }))
  const [[mutation]] = mockMutation.mock.calls
  await mutation.mutationFn()
  expect(portalRequestVoid).toHaveBeenCalledWith(
    '/libraries/w%2Flib',
    { method: 'DELETE' },
    { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true },
  )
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
    ['library', libraryId, 'details'],
    ['library', libraryId, 'versions', '2.0'],
    ['library', libraryId, 'class-changes', '2.0', 'Example', 'w.previous', '1.0'],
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
