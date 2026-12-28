import {
  InfiniteQueryObserver,
  QueryClient,
  useInfiniteQuery,
  type UseInfiniteQueryOptions,
} from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { useLibrariesBackendEnabled } from '@netcracker/qubership-apihub-ui-shared/features/system-extensions/useSystemExtensions'
import { FETCH_ERROR_EVENT } from '@netcracker/qubership-apihub-ui-shared/utils/requests'

import type { CatalogItemsDto, JavaClassSearchResultsDto } from '@portal/entities/libraries'
import { LIBRARIES_API_BASE_PATH, portalRequestJson } from '@portal/utils/requests'

import { SEARCH_RESULTS_PAGE_SIZE } from '../globalSearchConstants'
import { useJavaClassesGlobalSearch } from './useJavaClassesGlobalSearch'
import { useLibrariesGlobalSearch } from './useLibrariesGlobalSearch'

jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useInfiniteQuery: jest.fn(),
}))
jest.mock('@netcracker/qubership-apihub-ui-shared/utils/security', () => ({
  handleAuthentication: jest.fn(),
  isTokenRefreshed: () => false,
}))
jest.mock(
  '@netcracker/qubership-apihub-ui-shared/features/system-extensions/useSystemExtensions',
  () => ({ useLibrariesBackendEnabled: jest.fn() }),
)
jest.mock('@portal/utils/requests', () => ({
  LIBRARIES_API_BASE_PATH: '/libraries-backend/api/v1',
  portalRequestJson: jest.fn(),
}))

type SearchPage = CatalogItemsDto | JavaClassSearchResultsDto
type SearchOptions = UseInfiniteQueryOptions<SearchPage, Error>

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(useLibrariesBackendEnabled).mockReturnValue(true)
  jest.mocked(useInfiniteQuery).mockReturnValue(
    new InfiniteQueryObserver(new QueryClient(), { queryKey: ['idle'], enabled: false }).getCurrentResult(),
  )
})

const searches = [
  {
    name: 'libraries',
    hook: useLibrariesGlobalSearch,
    path: '/catalog/search',
    field: 'items',
    item: { catalogItemId: 'w.lib', kind: 'library', name: 'Example' },
  },
  {
    name: 'classes',
    path: '/catalog/search/classes',
    field: 'classes',
    hook: useJavaClassesGlobalSearch,
    item: { libraryId: 'w.lib', version: '1', classId: 'Example', qualifiedName: 'org.Example' },
  },
]

// Catalog identities become library route parameters only after the page has loaded.
test('retains both kinds in a single search page', () => {
  const result = new InfiniteQueryObserver(new QueryClient(), { queryKey: ['hits'], enabled: false }).getCurrentResult()
  jest.mocked(useInfiniteQuery).mockReturnValueOnce({
    ...result,
    data: {
      pages: [{ items: [searches[0].item, { catalogItemId: 'w.d', kind: 'dashboard', name: 'D' }] }],
      pageParams: [0],
    },
  } as ReturnType<typeof useInfiniteQuery>)
  renderToStaticMarkup(createElement(() => {
    const { libraries } = useLibrariesGlobalSearch({ workspace: 'w', textFilter: 'Example', enabled: true })
    expect(libraries).toMatchObject([{ libraryId: 'w.lib', kind: 'library', name: 'Example' }, {
      libraryId: 'w.d',
      kind: 'dashboard',
    }])
    return null
  }))
})

// Library and class searches share request validation, pagination, and cancellation contracts.
describe.each(searches)('$name global search', ({ field, path, hook, item }) => {
  function getOptions(options: Parameters<typeof hook>[0]): SearchOptions {
    return getSearchOptions(hook, options)
  }

  // HTTP failures stay in the search result and preserve cancellation instead of dispatching a global error.
  test.each([404, 500])('rejects HTTP %s without dispatching a global fetch error', async status => {
    const options = getOptions({ workspace: 'w', textFilter: 'Example', enabled: true })
    const onFetchError = jest.fn()
    const originalDispatchEvent = Object.getOwnPropertyDescriptor(globalThis, 'dispatchEvent')
    Object.defineProperty(globalThis, 'dispatchEvent', { configurable: true, value: onFetchError })
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ message: 'Search failed', code: 'SEARCH_ERROR' }),
        { status: status, headers: { 'Content-Type': 'application/json' } },
      ),
    )
    jest.mocked(portalRequestJson).mockImplementation(jest.requireActual('@portal/utils/requests').portalRequestJson)
    const controller = new AbortController()
    try {
      const queryFn = options.queryFn as (context: object) => Promise<unknown>
      await expect(queryFn({ signal: controller.signal, pageParam: 0 })).rejects.toMatchObject({
        message: 'Search failed',
      })
      expect(onFetchError.mock.calls.filter(([event]) => event.type === FETCH_ERROR_EVENT)).toEqual([])
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining(LIBRARIES_API_BASE_PATH),
        expect.objectContaining({ signal: controller.signal }),
      )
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

  // Requests trim filters and advance from page zero; a short page ends pagination.
  test('sends normalized filters, zero-based pages and cancellation signal', async () => {
    const options = getOptions({
      workspace: ' w ',
      textFilter: ' Example & more ',
      enabled: true,
      limit: 2,
    })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: 0 } } })
    const observer = new InfiniteQueryObserver(client, options)
    jest.mocked(portalRequestJson)
      .mockResolvedValueOnce({ [field]: [item, item] })
      .mockResolvedValueOnce({ [field]: [item] })
    try {
      await observer.refetch()
      expect(observer.getCurrentResult().hasNextPage).toBe(true)
      await observer.fetchNextPage()
      expect(observer.getCurrentResult().hasNextPage).toBe(false)
      expect(portalRequestJson).toHaveBeenCalledTimes(2)
      for (const [index, [url, init, requestOptions, signal]] of jest.mocked(portalRequestJson).mock.calls.entries()) {
        const parsed = new URL(String(url), 'https://example.test')
        expect(parsed.pathname).toBe(path)
        expect(Object.fromEntries(parsed.searchParams)).toEqual({
          workspace: 'w',
          textFilter: 'Example & more',
          limit: '2',
          page: String(index),
        })
        expect(init).toEqual({ method: 'GET' })
        expect(requestOptions).toEqual({ basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true })
        expect(signal).toBeInstanceOf(AbortSignal)
      }
    } finally {
      client.clear()
    }
  })

  // Only a nonblank top-level workspace enables requests.
  test.each(
    [
      ['a missing workspace', undefined],
      ['an empty workspace', ''],
      ['a blank workspace', '   '],
      ['a nested workspace', 'w.sub'],
    ] as const,
  )('disables search for %s without requesting', async (_case, workspace) => {
    const options = getOptions({ workspace: workspace, textFilter: 'Example', enabled: true })
    await expectDisabled(options)
  })

  // Feature flags and nonblank search text are required before any request runs.
  test.each([
    { name: 'search is disabled', enabled: false, textFilter: 'Example', backendEnabled: true },
    { name: 'the backend is disabled', enabled: true, textFilter: 'Example', backendEnabled: false },
    { name: 'the search text is blank', enabled: true, textFilter: '   ', backendEnabled: true },
    { name: 'the search text is empty', enabled: true, textFilter: '', backendEnabled: true },
  ])('disables requests when $name', async ({ enabled, textFilter, backendEnabled }) => {
    jest.mocked(useLibrariesBackendEnabled).mockReturnValue(backendEnabled)
    await expectDisabled(getOptions({ workspace: 'w', textFilter: textFilter, enabled: enabled }))
  })

  // A valid workspace enables search and uses the shared default page size when no limit is supplied.
  test('enables a top-level workspace and defaults the page size', async () => {
    const options = getOptions({ workspace: 'w', textFilter: 'Example', enabled: true })
    expect(options.enabled).toBe(true)
    jest.mocked(portalRequestJson).mockResolvedValue({ [field]: [] })
    const client = new QueryClient()
    try {
      await new InfiniteQueryObserver(client, options).refetch()
      const [[url]] = jest.mocked(portalRequestJson).mock.calls
      expect(new URL(String(url), 'https://example.test').searchParams.get('limit')).toBe(
        String(SEARCH_RESULTS_PAGE_SIZE),
      )
    } finally {
      client.clear()
    }
  })
})

test.each([
  { libraryId: ' w.lib ', version: ' 1.0/release ', expectedLibraryId: 'w.lib', expectedVersion: '1.0/release' },
  { libraryId: '   ', version: ' 1.0 ', expectedLibraryId: null, expectedVersion: null },
  { libraryId: ' w.lib ', version: '   ', expectedLibraryId: 'w.lib', expectedVersion: null },
])('serializes library and version filters for library "$libraryId" and version "$version"', async ({
  libraryId,
  version,
  expectedLibraryId,
  expectedVersion,
}) => {
  const options = getSearchOptions(useJavaClassesGlobalSearch, {
    workspace: 'w',
    textFilter: 'Example',
    enabled: true,
    libraryId: libraryId,
    version: version,
  })
  const client = new QueryClient()
  jest.mocked(portalRequestJson).mockResolvedValue({ classes: [] })
  try {
    await new InfiniteQueryObserver(client, options).refetch()
    const [[url]] = jest.mocked(portalRequestJson).mock.calls
    const params = new URL(String(url), 'https://example.test').searchParams
    expect(params.get('libraryId')).toBe(expectedLibraryId)
    expect(params.get('version')).toBe(expectedVersion)
  } finally {
    client.clear()
  }
})

test('keys class searches by trimmed library ID and version', () => {
  const filters = { workspace: 'w', textFilter: 'Example', enabled: true }
  const { queryKey } = getSearchOptions(useJavaClassesGlobalSearch, {
    ...filters,
    libraryId: ' w.lib ',
    version: ' 1 ',
  })
  expect(getSearchOptions(useJavaClassesGlobalSearch, { ...filters, libraryId: 'w.lib', version: '1' }).queryKey)
    .toEqual(queryKey)
  expect(getSearchOptions(useJavaClassesGlobalSearch, { ...filters, libraryId: 'w.other', version: '1' }).queryKey)
    .not.toEqual(queryKey)
  expect(getSearchOptions(useJavaClassesGlobalSearch, { ...filters, libraryId: 'w.lib', version: '2' }).queryKey)
    .not.toEqual(queryKey)
})

function getSearchOptions(
  useSearch: typeof useJavaClassesGlobalSearch | typeof useLibrariesGlobalSearch,
  options: Parameters<typeof useJavaClassesGlobalSearch>[0],
): SearchOptions {
  function Harness(): null {
    useSearch(options)
    return null
  }
  renderToStaticMarkup(createElement(Harness))
  return jest.mocked(useInfiniteQuery).mock.calls.at(-1)![0] as SearchOptions
}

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
