import { type UseInfiniteQueryOptions, useQuery, type UseQueryOptions } from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import type { Package } from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import { FETCH_ERROR_EVENT } from '@netcracker/qubership-apihub-ui-shared/utils/requests'

import type { CatalogItemsDto } from '@portal/entities/libraries'
import { useLibraries } from './useLibraries'

const mockCatalogQuery = jest.fn<object, [UseInfiniteQueryOptions<CatalogItemsDto['items'], Error>]>(() => ({}))

jest.mock('@tanstack/react-query', () => ({
  useQuery: jest.fn(),
  useInfiniteQuery: (options: UseInfiniteQueryOptions<CatalogItemsDto['items'], Error>) => mockCatalogQuery(options),
}))

beforeEach(() => {
  mockCatalogQuery.mockClear()
})
jest.mock('./useLibrariesEnabled', () => ({ useLibrariesEnabled: () => true }))
jest.mock('./usePackages', () => ({ PACKAGES_QUERY_KEY: 'packages' }))
jest.mock('@netcracker/qubership-apihub-ui-shared/utils/security', () => ({
  handleAuthentication: jest.fn(),
  isTokenRefreshed: () => false,
}))

test('updates groups without changing the libraries query key', () => {
  const originalGroups = [{ key: 'w.group', name: 'Original' }] as Package[]
  const renamedGroups = [{ key: 'w.group', name: 'Renamed' }] as Package[]
  const addedGroups = [...renamedGroups, { key: 'w.added', name: 'Added' }] as Package[]
  const items = [{ catalogItemId: 'w.lib', kind: 'library' }]
  const keys: unknown[] = []
  const returnedGroups: Package[][] = []
  function Harness(): null {
    const result = useLibraries({ parentPackageId: 'w', includeDescendants: true })
    returnedGroups.push(result.groups)
    expect(result.libraries).toMatchObject([{ libraryId: 'w.lib' }])
    return null
  }
  try {
    for (const groups of [originalGroups, renamedGroups, addedGroups]) {
      jest.mocked(useQuery)
        .mockReturnValueOnce({ data: groups, isInitialLoading: false, error: null } as ReturnType<typeof useQuery>)
        .mockReturnValueOnce({} as ReturnType<typeof useQuery>)
      mockCatalogQuery.mockReturnValueOnce({ data: { pages: [items] } })
      renderToStaticMarkup(createElement(Harness))
      keys.push(mockCatalogQuery.mock.calls.at(-1)![0].queryKey)
    }
    expect(keys[1]).toEqual(keys[0])
    expect(keys[2]).toEqual(keys[1])
    expect(returnedGroups[1]).toBe(renamedGroups)
    expect(returnedGroups[2]).toBe(addedGroups)
  } finally {
    jest.mocked(useQuery).mockReset()
  }
})

test('loads descendant libraries in a single scoped request even when group names fail', async () => {
  const groupsError = new Error('Groups unavailable')
  const items = [{ catalogItemId: 'w.group.lib', kind: 'library' }]
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
    Response.json({ items: items }),
  )
  try {
    jest.mocked(useQuery)
      .mockReturnValueOnce({ error: groupsError } as ReturnType<typeof useQuery>)
      .mockReturnValueOnce({} as ReturnType<typeof useQuery>)
    mockCatalogQuery.mockReturnValueOnce({ data: { pages: [items] }, isInitialLoading: false, error: null })
    renderToStaticMarkup(createElement(() => {
      expect(useLibraries({ parentPackageId: 'w', includeDescendants: true })).toMatchObject({
        libraries: [{ libraryId: 'w.group.lib' }],
        error: null,
        groupsError: groupsError,
      })
      return null
    }))
    const [[options]] = mockCatalogQuery.mock.calls
    expect(options.enabled).toBe(true)
    await expect(options.queryFn?.({
      queryKey: [],
      signal: new AbortController().signal,
      meta: undefined,
    })).resolves.toEqual(items)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const url = new URL(String(fetchMock.mock.calls[0][0]), 'http://localhost')
    expect(url.pathname).toBe('/libraries-backend/api/v1/catalog')
    expect(url.searchParams.get('parentPackageId')).toBe('w')
    expect(url.searchParams.get('showAllDescendants')).toBe('true')
  } finally {
    fetchMock.mockRestore()
    jest.mocked(useQuery).mockReset()
  }
})

test('continues through 100 full descendant pages and stops at the empty page', async () => {
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ items: [] }))
  try {
    jest.mocked(useQuery).mockReturnValue({} as ReturnType<typeof useQuery>)
    renderToStaticMarkup(createElement(() => {
      useLibraries({ parentPackageId: 'w', includeDescendants: true })
      return null
    }))
    const [[options]] = mockCatalogQuery.mock.calls
    const fullPage = Array<CatalogItemsDto['items'][number]>(100).fill({ kind: 'dashboard' } as CatalogItemsDto['items'][number])
    const pages = Array(100).fill(fullPage)
    const nextPage = options.getNextPageParam?.(fullPage, pages)
    expect(nextPage).toBe(100)
    await expect(options.queryFn?.({ queryKey: [], pageParam: nextPage, meta: undefined })).resolves.toEqual([])
    const url = new URL(String(fetchMock.mock.calls[0][0]), 'http://localhost')
    expect(url.searchParams.get('page')).toBe('100')
    expect(options.getNextPageParam?.([], [...pages, []])).toBeUndefined()
  } finally {
    fetchMock.mockRestore()
    jest.mocked(useQuery).mockReset()
  }
})

// The server page size includes items that the Library UI filters out.
test('loads the next catalog page before filtering favorite libraries', async () => {
  const fetchMock = jest.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.json({ items: Array(100).fill({ kind: 'dashboard' }) }))
    .mockResolvedValueOnce(Response.json({ items: [{ catalogItemId: 'w.lib', kind: 'library', name: 'Library' }] }))
  try {
    jest.mocked(useQuery).mockReturnValue({ isInitialLoading: false, error: null } as ReturnType<typeof useQuery>)
    renderToStaticMarkup(createElement(() => {
      useLibraries({ onlyFavorite: true, includeDescendants: true, lastReleaseVersionDetails: true })
      return null
    }))
    const options = jest.mocked(useQuery).mock.calls.at(-1)![0] as UseQueryOptions
    const queryFn = options.queryFn as (context: { signal: AbortSignal }) => Promise<unknown>
    await expect(queryFn({ signal: new AbortController().signal })).resolves.toMatchObject({
      libraries: [{ libraryId: 'w.lib', name: 'Library' }],
    })
    const url = new URL(String(fetchMock.mock.calls[1][0]), 'http://localhost')
    expect(url.pathname).toBe('/libraries-backend/api/v1/catalog')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      kind: 'library',
      language: 'java',
      onlyFavorite: 'true',
      textFilter: '',
      lastReleaseVersionDetails: 'true',
      page: '1',
      limit: '100',
    })
  } finally {
    fetchMock.mockRestore()
    jest.mocked(useQuery).mockReset()
  }
})

// Library service failures remain available inline instead of dispatching the global fetch error event.
test.each([404, 500])('keeps a libraries %s response inline without dispatching FETCH_ERROR_EVENT', async status => {
  const dispatch = jest.fn()
  const originalDispatch = Object.getOwnPropertyDescriptor(globalThis, 'dispatchEvent')
  Object.defineProperty(globalThis, 'dispatchEvent', { configurable: true, value: dispatch })
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(
      JSON.stringify({ message: 'Libraries unavailable', status: status }),
      { status: status, headers: { 'Content-Type': 'application/json' } },
    ),
  )
  function Harness(): null {
    useLibraries({ parentPackageId: 'w' })
    return null
  }
  try {
    jest.mocked(useQuery).mockReturnValue(
      { data: undefined, isInitialLoading: false, error: null } as ReturnType<typeof useQuery>,
    )
    renderToStaticMarkup(createElement(Harness))
    const options = jest.mocked(useQuery).mock.calls.at(-1)![0] as UseQueryOptions
    const queryFn = options.queryFn as (context: { signal: AbortSignal }) => Promise<unknown>
    await expect(queryFn({ signal: new AbortController().signal })).rejects.toMatchObject({
      message: 'Libraries unavailable',
      status: status,
    })
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/libraries-backend/api/v1/catalog?'),
      expect.anything(),
    )
    expect(dispatch.mock.calls.filter(([event]) => event.type === FETCH_ERROR_EVENT)).toEqual([])
  } finally {
    fetchMock.mockRestore()
    jest.mocked(useQuery).mockReset()
    if (originalDispatch) {
      Object.defineProperty(globalThis, 'dispatchEvent', originalDispatch)
    } else {
      Reflect.deleteProperty(globalThis, 'dispatchEvent')
    }
  }
})
