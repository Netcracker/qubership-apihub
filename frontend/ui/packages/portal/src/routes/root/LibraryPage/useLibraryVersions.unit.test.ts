import { InfiniteQueryObserver, QueryClient, type UseInfiniteQueryOptions, type UseQueryOptions } from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { LibraryVersionSortBy, LibraryVersionSortOrder, type LibraryVersionsDto } from '@portal/entities/libraries'
import { LIBRARIES_API_BASE_PATH, portalRequestJson } from '@portal/utils/requests'
import { useLibraryVersion, useLibraryVersions, usePagedLibraryVersions } from './useLibraryVersions'

jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQueryClient: () => mockClient,
  useInfiniteQuery: (options: UseInfiniteQueryOptions<LibraryVersionsDto, Error>) => mockPagedQuery(options),
  useQuery: (options: UseQueryOptions) => mockCompleteQuery(options),
}))
jest.mock('@netcracker/qubership-apihub-api-doc-viewer', () => ({}))
jest.mock('@portal/routes/root/BasePage/Notification', () => ({}))
jest.mock('@portal/utils/requests', () => ({
  ...jest.requireActual('@portal/utils/requests'),
  portalRequestJson: jest.fn(),
}))

const mockClient = new QueryClient({
  defaultOptions: { queries: { retry: false } },
  logger: { ...console, error: jest.fn() },
})
const mockPagedQuery = jest.fn<object, [UseInfiniteQueryOptions<LibraryVersionsDto, Error>]>(() => ({}))
const mockCompleteQuery = jest.fn<object, [UseQueryOptions]>(() => ({}))

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(portalRequestJson).mockReset()
})

test('keeps missing version details on the local not-found path', async () => {
  renderToStaticMarkup(createElement(() => {
    useLibraryVersion('library', '1')
    return null
  }))
  const [[options]] = mockCompleteQuery.mock.calls
  const { signal } = new AbortController()
  jest.mocked(portalRequestJson).mockRejectedValueOnce(undefined)

  await expect(options.queryFn?.({ queryKey: [], signal: signal, meta: undefined })).rejects.toBeUndefined()
  expect(portalRequestJson).toHaveBeenCalledWith(
    '/libraries/library/versions/1',
    { method: 'GET' },
    { basePath: LIBRARIES_API_BASE_PATH, ignoreNotFound: true, suppressGlobalError: true },
    signal,
  )
})

test('encodes the version page request and stops after a short or empty page', async () => {
  renderToStaticMarkup(createElement(() => {
    usePagedLibraryVersions({
      libraryId: 'group/library',
      textFilter: 'a%_ & b',
      sortBy: LibraryVersionSortBy.VERSION,
      sortOrder: LibraryVersionSortOrder.ASC,
      limit: 2,
    })
    return null
  }))
  const [[options]] = mockPagedQuery.mock.calls
  const { signal } = new AbortController()
  const version: LibraryVersionsDto['versions'][number] = {
    libraryId: 'group/library',
    version: '1',
    status: 'release',
    createdBy: { type: 'user', id: 'alice' },
  }
  const page = { versions: [version, version] }
  jest.mocked(portalRequestJson).mockResolvedValue(page)
  expect(await options.queryFn?.({ queryKey: [], signal: signal, meta: undefined })).toBe(page)
  const [[path, , config, actualSignal]] = jest.mocked(portalRequestJson).mock.calls
  const url = new URL(String(path), 'http://localhost')
  expect(url.pathname).toBe('/libraries/group%2Flibrary/versions')
  expect(Object.fromEntries(url.searchParams)).toEqual({
    textFilter: 'a%_ & b',
    sortBy: 'version',
    sortOrder: 'asc',
    limit: '2',
    page: '0',
  })
  expect(config).toEqual({ basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true })
  expect(actualSignal).toBe(signal)
  expect(options.getNextPageParam?.(page, [page])).toBe(1)
  expect(options.getNextPageParam?.({ versions: [version] }, [page])).toBeUndefined()
  expect(options.getNextPageParam?.({ versions: [] }, [page])).toBeUndefined()
})

test('keeps status, text, sort and limit variants under the library prefix', async () => {
  const base = { libraryId: 'lib' }
  const variants: Parameters<typeof usePagedLibraryVersions>[0][] = [
    base,
    { ...base, status: 'draft' },
    { ...base, textFilter: 'stable' },
    { ...base, sortBy: LibraryVersionSortBy.VERSION },
    { ...base, sortOrder: LibraryVersionSortOrder.ASC },
    { ...base, limit: 1 },
  ]
  for (const variant of variants) {
    renderToStaticMarkup(createElement(() => {
      usePagedLibraryVersions(variant)
      return null
    }))
  }
  const keys = mockPagedQuery.mock.calls.map(([options]) => options.queryKey)
  expect(keys.map(key => key?.slice(0, 4))).toEqual(variants.map(() => ['library', 'lib', 'versions', 'paged']))
  expect(new Set(keys.map(key => JSON.stringify(key))).size).toBe(variants.length)
  const [, [draft]] = mockPagedQuery.mock.calls
  await draft.queryFn?.({ queryKey: [], pageParam: 1, meta: undefined })
  const [[path]] = jest.mocked(portalRequestJson).mock.calls
  expect(Object.fromEntries(new URL(String(path), 'http://localhost').searchParams)).toMatchObject({
    status: 'draft',
    sortBy: 'createdAt',
    sortOrder: 'desc',
    page: '1',
  })
})

test('distinguishes a failed next page from a failed initial load or refresh', async () => {
  const version = { libraryId: 'lib', version: '1', status: 'release', createdBy: { type: 'user', id: 'alice' } }
  jest.mocked(portalRequestJson)
    .mockRejectedValueOnce(new Error('Initial load failed'))
    .mockResolvedValueOnce({ versions: [version] })
    .mockRejectedValue(new Error('Versions unavailable'))
  let result!: ReturnType<typeof usePagedLibraryVersions>
  mockPagedQuery.mockImplementationOnce(options => new InfiniteQueryObserver(mockClient, options).getCurrentResult())
  const Harness = (): null => {
    result = usePagedLibraryVersions({ libraryId: 'lib', limit: 1 })
    return null
  }
  try {
    renderToStaticMarkup(createElement(Harness))
    mockPagedQuery.mockReturnValueOnce(await result.refetch())
    renderToStaticMarkup(createElement(Harness))
    expect(result.error?.message).toBe('Initial load failed')
    expect(result.isFetchNextPageError).toBe(false)

    await result.refetch()
    mockPagedQuery.mockReturnValueOnce(await result.fetchNextPage())
    renderToStaticMarkup(createElement(Harness))
    expect(result.isFetchNextPageError).toBe(true)
    expect(result.versions).toHaveLength(1)

    mockPagedQuery.mockReturnValueOnce(await result.refetch())
    renderToStaticMarkup(createElement(Harness))
    expect(result.error?.message).toBe('Versions unavailable')
    expect(result.isFetchNextPageError).toBe(false)
    expect(result.hasNextPage).toBe(true)
  } finally {
    mockClient.clear()
  }
})

test('an append request does not cancel an in-flight refresh of the first page', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnMount: false } } })
  const version: LibraryVersionsDto['versions'][number] = {
    libraryId: 'lib',
    version: '2',
    status: 'release',
    createdBy: { type: 'user', id: 'alice' },
  }
  const refreshedPage = { versions: [{ ...version, version: '3' }] }
  let completeRefresh!: (page: LibraryVersionsDto) => void
  jest.mocked(portalRequestJson)
    .mockImplementationOnce(() => new Promise<LibraryVersionsDto>(resolve => {
      completeRefresh = resolve
    }))
    .mockResolvedValue({ versions: [version] })

  let fetchNextPage!: ReturnType<typeof usePagedLibraryVersions>['fetchNextPage']
  let observer!: InfiniteQueryObserver<LibraryVersionsDto, Error>
  mockPagedQuery.mockImplementationOnce(options => {
    client.setQueryData(options.queryKey!, { pages: [{ versions: [version] }], pageParams: [0] })
    observer = new InfiniteQueryObserver(client, options)
    return observer.getCurrentResult()
  })
  renderToStaticMarkup(createElement(() => {
    ({ fetchNextPage } = usePagedLibraryVersions({ libraryId: 'lib', limit: 1 }))
    return null
  }))
  const stop = observer.subscribe(() => undefined)
  try {
    const refresh = client.invalidateQueries({ queryKey: ['library', 'lib', 'versions'] })
    expect(observer.getCurrentResult().isFetching).toBe(true)
    const append = fetchNextPage()
    completeRefresh(refreshedPage)
    await Promise.all([refresh, append])
    expect(portalRequestJson).toHaveBeenCalledTimes(1)
    expect(observer.getCurrentResult().data?.pages).toEqual([refreshedPage])
  } finally {
    stop()
    client.clear()
  }
})

test('the complete reader loads later pages using its original key and transport', async () => {
  const version = { version: '1', labels: [] }
  jest.mocked(portalRequestJson)
    .mockResolvedValueOnce({ versions: Array.from({ length: 100 }, () => version) })
    .mockResolvedValueOnce({ versions: [{ ...version, version: '2' }] })
  renderToStaticMarkup(createElement(() => {
    useLibraryVersions('lib')
    return null
  }))
  const [[options]] = mockCompleteQuery.mock.calls
  expect(options.queryKey).toEqual(['library', 'lib', 'versions'])
  const result = await options.queryFn?.({ queryKey: [], meta: undefined })
  expect(result).toMatchObject({ versions: [...Array(100).fill({ version: '1' }), { version: '2' }] })
  expect(jest.mocked(portalRequestJson).mock.calls.map(([path]) => path)).toEqual([
    '/libraries/lib/versions?limit=100&page=0',
    '/libraries/lib/versions?limit=100&page=1',
  ])
})
