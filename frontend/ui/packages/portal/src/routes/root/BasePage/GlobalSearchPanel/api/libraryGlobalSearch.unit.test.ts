import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { InfiniteQueryObserver, QueryClient, useInfiniteQuery, type UseInfiniteQueryOptions } from '@tanstack/react-query'

import { FETCH_ERROR_EVENT } from '@netcracker/qubership-apihub-ui-shared/utils/requests'

import type { JavaClassSearchResultsDto, LibrarySearchResultsDto } from '@portal/entities/libraries'
import { useLibrariesEnabled } from '@portal/routes/root/useLibrariesEnabled'
import { LIBRARIES_API_BASE_PATH, portalRequestJson } from '@portal/utils/requests'
import { SEARCH_RESULTS_PAGE_SIZE } from '../globalSearchConstants'
import { useJavaClassesGlobalSearch } from './useJavaClassesGlobalSearch'
import { useLibrariesGlobalSearch } from './useLibrariesGlobalSearch'

jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useInfiniteQuery: jest.fn(),
}))
jest.mock('@netcracker/qubership-apihub-ui-shared/utils/security', () => ({
  handleAuthentication: jest.fn(), isTokenRefreshed: () => false,
}))
jest.mock('@portal/routes/root/useLibrariesEnabled', () => ({ useLibrariesEnabled: jest.fn() }))
jest.mock('@portal/utils/requests', () => ({
  LIBRARIES_API_BASE_PATH: '/libraries-backend/api/v1',
  portalRequestJson: jest.fn(),
}))

type SearchPage = LibrarySearchResultsDto | JavaClassSearchResultsDto
type SearchOptions = UseInfiniteQueryOptions<SearchPage, Error>

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(useLibrariesEnabled).mockReturnValue(true)
  jest.mocked(useInfiniteQuery).mockReturnValue(
    new InfiniteQueryObserver(new QueryClient(), { queryKey: ['idle'], enabled: false }).getCurrentResult(),
  )
})

const searches = [
  { name: 'libraries', hook: useLibrariesGlobalSearch, item: { libraryId: 'w.lib', name: 'Example' } },
  {
    name: 'classes',
    hook: useJavaClassesGlobalSearch,
    item: { libraryId: 'w.lib', version: '1', classId: 'Example', qualifiedName: 'org.Example' },
  },
]

describe.each(searches)('$name global search', ({ name, hook, item }) => {
  function getOptions(options: Parameters<typeof hook>[0]): SearchOptions {
    function Harness(): null {
      hook(options)
      return null
    }
    renderToStaticMarkup(createElement(Harness))
    return jest.mocked(useInfiniteQuery).mock.calls.at(-1)![0] as SearchOptions
  }

  test.each([404, 500])('rejects HTTP %p without dispatching a global fetch error', async status => {
    const options = getOptions({ workspace: 'w', textFilter: 'Example', enabled: true })
    const onFetchError = jest.fn()
    const originalDispatchEvent = Object.getOwnPropertyDescriptor(globalThis, 'dispatchEvent')
    Object.defineProperty(globalThis, 'dispatchEvent', { configurable: true, value: onFetchError })
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(
      JSON.stringify({ message: 'Search failed', code: 'SEARCH_ERROR' }),
      { status: status, headers: { 'Content-Type': 'application/json' } },
    ))
    jest.mocked(portalRequestJson).mockImplementation(jest.requireActual('@portal/utils/requests').portalRequestJson)
    const controller = new AbortController()
    try {
      const queryFn = options.queryFn as (context: object) => Promise<unknown>
      await expect(queryFn({ signal: controller.signal, pageParam: 0 })).rejects.toMatchObject({
        message: 'Search failed',
      })
      expect(onFetchError.mock.calls.filter(([event]) => event.type === FETCH_ERROR_EVENT)).toEqual([])
      expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining(LIBRARIES_API_BASE_PATH),
        expect.objectContaining({ signal: controller.signal }))
    } finally {
      fetchMock.mockRestore()
      if (originalDispatchEvent) {
        Object.defineProperty(globalThis, 'dispatchEvent', originalDispatchEvent)
      } else {
        Reflect.deleteProperty(globalThis, 'dispatchEvent')
      }
      jest.mocked(portalRequestJson).mockReset()
    }
  })

  test('sends normalized filters, zero-based pages and cancellation signal', async () => {
    const options = getOptions({
      workspace: ' w ', textFilter: ' Example & more ', enabled: true, limit: 2,
      language: 'java', repository: 'maven central', libraryId: 'w.lib', version: '1.0',
      kinds: ['class', 'interface'],
    })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: 0 } } })
    const observer = new InfiniteQueryObserver(client, options)
    jest.mocked(portalRequestJson)
      .mockResolvedValueOnce({ [name]: [item, item] })
      .mockResolvedValueOnce({ [name]: [item] })
    try {
      await observer.refetch()
      expect(observer.getCurrentResult().hasNextPage).toBe(true)
      await observer.fetchNextPage()
      expect(observer.getCurrentResult().hasNextPage).toBe(false)
      expect(portalRequestJson).toHaveBeenCalledTimes(2)
      for (const [index, [url, init, requestOptions, signal]] of jest.mocked(portalRequestJson).mock.calls.entries()) {
        const parsed = new URL(String(url), 'https://example.test')
        expect(parsed.pathname).toBe(`/search/${name}`)
        expect(Object.fromEntries(parsed.searchParams)).toEqual({
          workspace: 'w', textFilter: 'Example & more', limit: '2', page: String(index),
          ...(name === 'libraries'
            ? { language: 'java', repository: 'maven central' }
            : { libraryId: 'w.lib', version: '1.0', kind: 'class,interface' }),
        })
        expect(init).toEqual({ method: 'GET' })
        expect(requestOptions).toEqual({ basePath: LIBRARIES_API_BASE_PATH, customErrorHandler: expect.any(Function) })
        expect(signal).toBeInstanceOf(AbortSignal)
      }
    } finally {
      client.clear()
    }
  })

  test.each([undefined, '', '   ', 'w.sub'])('disables invalid workspace %p without requesting', async workspace => {
    const options = getOptions({ workspace: workspace, textFilter: 'Example', enabled: true })
    await expectDisabled(options)
  })

  test.each([0, -1, 1.5, 101, NaN, Infinity])('disables invalid limit %p without requesting', async limit => {
    const options = getOptions({ workspace: 'w', textFilter: 'Example', enabled: true, limit: limit })
    expect(options.queryKey?.at(-1)).toBeUndefined()
    await expectDisabled(options)
  })

  test.each([1, 100])('accepts limit boundary %p for requests and pagination', async limit => {
    const options = getOptions({ workspace: 'w', textFilter: 'Example', enabled: true, limit: limit })
    expect(options.enabled).toBe(true)
    expect(options.queryKey?.at(-1)).toBe(limit)
    jest.mocked(portalRequestJson).mockResolvedValue({ [name]: Array.from({ length: limit }, () => item) })
    const client = new QueryClient()
    try {
      const observer = new InfiniteQueryObserver(client, options)
      await observer.refetch()
      expect(observer.getCurrentResult().hasNextPage).toBe(true)
      const [[url]] = jest.mocked(portalRequestJson).mock.calls
      expect(new URL(String(url), 'https://example.test').searchParams.get('limit')).toBe(String(limit))
    } finally {
      client.clear()
    }
  })

  test.each(['  value  ', '', '   '])('normalizes optional filter %p in the request and query key', async filter => {
    const normalizedFilter = filter.trim() || undefined
    const base = { workspace: 'w', textFilter: 'Example', enabled: true, libraryId: 'w.lib' }
    const options = getOptions({ ...base, version: filter, repository: filter })
    const canonicalOptions = getOptions({ ...base, version: normalizedFilter, repository: normalizedFilter })
    expect(options.queryKey).toEqual(canonicalOptions.queryKey)
    jest.mocked(portalRequestJson).mockResolvedValue({ [name]: [] })
    const client = new QueryClient()
    try {
      await new InfiniteQueryObserver(client, options).refetch()
      const [[url]] = jest.mocked(portalRequestJson).mock.calls
      const params = new URL(String(url), 'https://example.test').searchParams
      expect(params.get(name === 'libraries' ? 'repository' : 'version')).toBe(normalizedFilter ?? null)
    } finally {
      client.clear()
    }
  })

  test.each([
    { enabled: false, textFilter: 'Example', backendEnabled: true },
    { enabled: true, textFilter: 'Example', backendEnabled: false },
    { enabled: true, textFilter: '   ', backendEnabled: true },
    { enabled: true, textFilter: '', backendEnabled: true },
  ])('disables search for %p', async ({ enabled, textFilter, backendEnabled }) => {
    jest.mocked(useLibrariesEnabled).mockReturnValue(backendEnabled)
    await expectDisabled(getOptions({ workspace: 'w', textFilter: textFilter, enabled: enabled }))
  })

  test('enables a top-level workspace and defaults the page size', async () => {
    const options = getOptions({ workspace: 'w', textFilter: 'Example', enabled: true })
    expect(options.enabled).toBe(true)
    jest.mocked(portalRequestJson).mockResolvedValue({ [name]: [] })
    const client = new QueryClient()
    try {
      await new InfiniteQueryObserver(client, options).refetch()
      const [[url]] = jest.mocked(portalRequestJson).mock.calls
      expect(new URL(String(url), 'https://example.test').searchParams.get('limit')).toBe(String(SEARCH_RESULTS_PAGE_SIZE))
    } finally {
      client.clear()
    }
  })

  if (name === 'classes') {
    test.each([
      { kinds: ['interface', 'class', 'interface'] as const, expected: ['class', 'interface'], param: 'class,interface' },
      { kinds: [] as const, expected: undefined, param: null },
    ])('canonicalizes kinds $kinds in the query key and request', async ({ kinds, expected, param }) => {
      const options = getOptions({ workspace: 'w', textFilter: 'Example', enabled: true, kinds: kinds })
      expect(options.queryKey?.at(-2)).toEqual(expected)
      expect(kinds).toEqual(kinds.length ? ['interface', 'class', 'interface'] : [])
      jest.mocked(portalRequestJson).mockResolvedValue({ classes: [] })
      const client = new QueryClient()
      try {
        await new InfiniteQueryObserver(client, options).refetch()
        const [[url]] = jest.mocked(portalRequestJson).mock.calls
        expect(new URL(String(url), 'https://example.test').searchParams.get('kind')).toBe(param)
      } finally {
        client.clear()
      }
    })

    test.each([undefined, '', '   '])('omits version when libraryId is %p', async libraryId => {
      const options = getOptions({ workspace: 'w', textFilter: 'Example', enabled: true, libraryId: libraryId, version: '1' })
      jest.mocked(portalRequestJson).mockResolvedValue({ classes: [] })
      const client = new QueryClient()
      try {
        await new InfiniteQueryObserver(client, options).refetch()
        const [[url]] = jest.mocked(portalRequestJson).mock.calls
        const { searchParams } = new URL(String(url), 'https://example.test')
        expect(searchParams.has('version')).toBe(false)
        expect(searchParams.has('libraryId')).toBe(false)
        expect(searchParams.has('kind')).toBe(false)
      } finally {
        client.clear()
      }
    })
  }
})

async function expectDisabled(options: SearchOptions): Promise<void> {
  expect(options.enabled).toBe(false)
  const client = new QueryClient()
  const observer = new InfiniteQueryObserver(client, options)
  const unsubscribe = observer.subscribe(() => undefined)
  try {
    await Promise.resolve()
    expect(portalRequestJson).not.toHaveBeenCalled()
  } finally {
    unsubscribe()
    client.clear()
  }
}
