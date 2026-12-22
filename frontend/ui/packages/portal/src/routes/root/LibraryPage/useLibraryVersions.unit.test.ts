import { InfiniteQueryObserver, QueryClient, type UseInfiniteQueryOptions, type UseQueryOptions } from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { LibraryVersionSortBy, LibraryVersionSortOrder, type LibraryVersionsDto } from '@portal/entities/libraries'
import { requestJsonWithError } from '@portal/utils/requestJsonWithError'
import { LIBRARIES_API_BASE_PATH, portalRequestJson } from '@portal/utils/requests'
import { useLibraryVersions, usePagedLibraryVersions } from './useLibraryVersions'

jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useInfiniteQuery: (options: UseInfiniteQueryOptions<LibraryVersionsDto, Error>) => mockPagedQuery(options),
  useQuery: (options: UseQueryOptions) => mockCompleteQuery(options),
}))
jest.mock('@netcracker/qubership-apihub-api-doc-viewer', () => ({}))
jest.mock('@portal/routes/root/BasePage/Notification', () => ({}))
jest.mock('@portal/utils/requestJsonWithError', () => ({ requestJsonWithError: jest.fn() }))
jest.mock('@portal/utils/requests', () => ({
  ...jest.requireActual('@portal/utils/requests'),
  portalRequestJson: jest.fn(),
}))

const mockPagedQuery = jest.fn<object, [UseInfiniteQueryOptions<LibraryVersionsDto, Error>]>(() => ({}))
const mockCompleteQuery = jest.fn<object, [UseQueryOptions]>(() => ({}))

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(requestJsonWithError).mockReset()
  jest.mocked(portalRequestJson).mockReset()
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
  jest.mocked(requestJsonWithError).mockResolvedValue(page)
  expect(await options.queryFn?.({ queryKey: [], signal: signal, meta: undefined })).toBe(page)
  const [[path, , config, actualSignal]] = jest.mocked(requestJsonWithError).mock.calls
  const url = new URL(String(path), 'http://localhost')
  expect(url.pathname).toBe('/libraries/group%2Flibrary/versions')
  expect(Object.fromEntries(url.searchParams)).toEqual({
    textFilter: 'a%_ & b',
    sortBy: 'version',
    sortOrder: 'asc',
    limit: '2',
    page: '0',
  })
  expect(config.basePath).toBe(LIBRARIES_API_BASE_PATH)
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
  expect(keys.map(key => key?.slice(0, 3))).toEqual(variants.map(() => ['library-versions', 'lib', 'paged']))
  expect(new Set(keys.map(key => JSON.stringify(key))).size).toBe(variants.length)
  const [, [draft]] = mockPagedQuery.mock.calls
  await draft.queryFn?.({ queryKey: [], pageParam: 1, meta: undefined })
  const [[path]] = jest.mocked(requestJsonWithError).mock.calls
  expect(Object.fromEntries(new URL(String(path), 'http://localhost').searchParams)).toMatchObject({
    status: 'draft',
    sortBy: 'createdAt',
    sortOrder: 'desc',
    page: '1',
  })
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
  jest.mocked(requestJsonWithError)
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
    const refresh = client.invalidateQueries({ queryKey: ['library-versions', 'lib'] })
    expect(observer.getCurrentResult().isFetching).toBe(true)
    const append = fetchNextPage()
    completeRefresh(refreshedPage)
    await Promise.all([refresh, append])
    expect(requestJsonWithError).toHaveBeenCalledTimes(1)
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
  expect(options.queryKey).toEqual(['library-versions', 'lib'])
  const result = await options.queryFn?.({ queryKey: [], meta: undefined })
  expect(result).toMatchObject({ versions: [...Array(100).fill({ version: '1' }), { version: '2' }] })
  expect(jest.mocked(portalRequestJson).mock.calls.map(([path]) => path)).toEqual([
    '/libraries/lib/versions?limit=100&page=0',
    '/libraries/lib/versions?limit=100&page=1',
  ])
})
