import {
  QueryClient,
  QueryObserver,
  type UseInfiniteQueryOptions,
  useQuery,
  type UseQueryOptions,
} from '@tanstack/react-query'
import { createElement, useRef } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import type { Package } from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import { FETCH_ERROR_EVENT } from '@netcracker/qubership-apihub-ui-shared/utils/requests'

import type { CatalogItemsDto } from '@portal/entities/libraries'

import { useLibraries, usePagedLibraries } from './useLibraries'

const mockCatalogQuery = jest.fn<object, [UseInfiniteQueryOptions<CatalogItemsDto['items'], Error>]>(() => ({}))

jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQuery: jest.fn(),
  useInfiniteQuery: (options: UseInfiniteQueryOptions<CatalogItemsDto['items'], Error>) => mockCatalogQuery(options),
}))

jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useRef: jest.fn(),
}))
jest.mock(
  '@netcracker/qubership-apihub-ui-shared/features/system-extensions/useSystemExtensions',
  () => ({ useLibrariesBackendEnabled: () => true }),
)
jest.mock('./usePackages', () => ({ PACKAGES_QUERY_KEY: 'packages' }))
jest.mock('@netcracker/qubership-apihub-ui-shared/utils/security', () => ({
  handleAuthentication: jest.fn(),
  isTokenRefreshed: () => false,
}))

beforeEach(() => {
  mockCatalogQuery.mockReset().mockReturnValue({})
  jest.mocked(useQuery).mockReset().mockReturnValue({} as ReturnType<typeof useQuery>)
  jest.mocked(useRef).mockReset().mockImplementation(jest.requireActual<{ useRef: typeof useRef }>('react').useRef)
})

test('retries the failed dashboard first page without advancing libraries', () => {
  const retryDashboards = jest.fn()
  const fetchNextLibraries = jest.fn()
  const refetchLibraries = jest.fn()
  mockCatalogQuery
    .mockReturnValueOnce({ error: new Error('Dashboard request failed'), refetch: retryDashboards })
    .mockReturnValueOnce({ hasNextPage: true, fetchNextPage: fetchNextLibraries, refetch: refetchLibraries })

  renderPagedLibraries().retry()

  expect(retryDashboards).toHaveBeenCalledTimes(1)
  expect(fetchNextLibraries).not.toHaveBeenCalled()
  expect(refetchLibraries).not.toHaveBeenCalled()
})

test('retries only the failed library next page', () => {
  const fetchNextLibraries = jest.fn().mockResolvedValue(undefined)
  const fetchNextDashboards = jest.fn().mockResolvedValue(undefined)
  const refetchLibraries = jest.fn()
  const refetchDashboards = jest.fn()
  const dashboards = { hasNextPage: true, fetchNextPage: fetchNextDashboards, refetch: refetchDashboards }
  const libraries = { hasNextPage: true, fetchNextPage: fetchNextLibraries, refetch: refetchLibraries }
  const dashboardPaging = { current: false }
  const libraryPaging = { current: false }
  const renderQueries = (error?: Error): ReturnType<typeof usePagedLibraries> => {
    jest.mocked(useRef).mockReturnValueOnce(dashboardPaging).mockReturnValueOnce(libraryPaging)
    mockCatalogQuery.mockReturnValueOnce(dashboards).mockReturnValueOnce({ ...libraries, error: error })
    return renderPagedLibraries()
  }

  renderQueries().fetchNextPage()
  fetchNextLibraries.mockClear()
  fetchNextDashboards.mockClear()
  renderQueries(new Error('Library page request failed')).retry()

  expect(fetchNextLibraries).toHaveBeenCalledTimes(1)
  expect(fetchNextLibraries).toHaveBeenCalledWith({ cancelRefetch: false })
  expect(fetchNextDashboards).not.toHaveBeenCalled()
  expect(refetchLibraries).not.toHaveBeenCalled()
  expect(refetchDashboards).not.toHaveBeenCalled()
})

test('disables dashboard requests for library-only consumers', () => {
  const client = new QueryClient()
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ items: [] }))
  renderToStaticMarkup(createElement(() => {
    useLibraries({ parentPackageId: 'w', includeDashboards: false })
    return null
  }))
  const [[options]] = jest.mocked(useQuery).mock.calls
  const dashboardOptions = options as UseQueryOptions
  const dashboardQuery = new QueryObserver(client, dashboardOptions)
  const unsubscribe = dashboardQuery.subscribe(() => undefined)
  try {
    expect(dashboardOptions).toMatchObject({ enabled: false })
    expect(fetchMock).not.toHaveBeenCalled()
  } finally {
    unsubscribe()
    fetchMock.mockRestore()
    client.clear()
  }
})

test('updates groups without changing the libraries query key', () => {
  const originalGroups = [{ key: 'w.group', name: 'Original' }] as Package[]
  const renamedGroups = [{ key: 'w.group', name: 'Renamed' }] as Package[]
  const addedGroups = [...renamedGroups, { key: 'w.added', name: 'Added' }] as Package[]
  const items = [{ catalogItemId: 'w.lib', kind: 'library' }]
  const keys: unknown[] = []
  const returnedGroups: Package[][] = []
  function Harness(): null {
    const result = usePagedLibraries({ parentPackageId: 'w', includeDescendants: true })
    returnedGroups.push(result.groups)
    expect(result.libraries).toMatchObject([{ libraryId: 'w.lib' }])
    return null
  }
  try {
    for (const groups of [originalGroups, renamedGroups, addedGroups]) {
      jest.mocked(useQuery).mockReturnValueOnce({ data: groups } as ReturnType<typeof useQuery>)
      mockCatalogQuery
        .mockReturnValueOnce({ data: { pages: [[]] } })
        .mockReturnValueOnce({ data: { pages: [items] } })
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
    jest.mocked(useQuery).mockReturnValueOnce({ error: groupsError } as ReturnType<typeof useQuery>)
    mockCatalogQuery
      .mockReturnValueOnce({ data: { pages: [[]] }, isInitialLoading: false, error: null })
      .mockReturnValueOnce({ data: { pages: [items] }, isInitialLoading: false, error: null })
    renderToStaticMarkup(createElement(() => {
      expect(usePagedLibraries({ parentPackageId: 'w', includeDescendants: true })).toMatchObject({
        libraries: [{ libraryId: 'w.group.lib' }],
        error: null,
        groupsError: groupsError,
      })
      return null
    }))
    const [options] = mockCatalogQuery.mock.calls.at(-1)!
    expect(options.enabled).toBe(true)
    await expect(
      options.queryFn?.({
        queryKey: [],
        signal: new AbortController().signal,
        meta: undefined,
      }),
    ).resolves.toEqual(items)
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
      usePagedLibraries({ parentPackageId: 'w', includeDescendants: true })
      return null
    }))
    const [[options]] = mockCatalogQuery.mock.calls
    const fullPage = Array<CatalogItemsDto['items'][number]>(100).fill(
      { kind: 'dashboard' } as CatalogItemsDto['items'][number],
    )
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

test('probes favorites with one catalog item', async () => {
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
    Response.json({ items: [{ catalogItemId: 'w.lib', kind: 'library', name: 'Library' }] }),
  )
  try {
    jest.mocked(useQuery).mockReturnValue({} as ReturnType<typeof useQuery>)
    renderToStaticMarkup(createElement(() => {
      useLibraries({ onlyFavorite: true, limit: 1 })
      return null
    }))
    const options = jest.mocked(useQuery).mock.calls.at(-1)![0] as UseQueryOptions
    const queryFn = options.queryFn as (context: { signal: AbortSignal }) => Promise<unknown>
    await expect(queryFn({ signal: new AbortController().signal })).resolves.toMatchObject({
      libraries: [{ libraryId: 'w.lib' }],
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const url = new URL(String(fetchMock.mock.calls[0][0]), 'http://localhost')
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ kind: 'library', onlyFavorite: 'true', limit: '1' })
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

function renderPagedLibraries(): ReturnType<typeof usePagedLibraries> {
  let result!: ReturnType<typeof usePagedLibraries>
  renderToStaticMarkup(createElement(() => {
    result = usePagedLibraries({ parentPackageId: 'w' })
    return null
  }))
  return result
}
