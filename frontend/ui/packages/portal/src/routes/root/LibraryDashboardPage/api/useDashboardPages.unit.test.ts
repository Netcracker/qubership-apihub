import {
  type FetchNextPageOptions,
  InfiniteQueryObserver,
  QueryClient,
  type UseInfiniteQueryOptions,
} from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import { useLibraryNextPageError } from '@portal/routes/root/LibraryPage/useLibraryNextPageError'
import { portalRequestJson } from '@portal/utils/requests'

import { useDashboardChangePages } from './useDashboardChanges'
import { type DashboardPagesResult, useDashboardPages } from './useDashboardPages'

type Page = unknown[] | null
type PageOptions = UseInfiniteQueryOptions<Page, Error>
type Observer = InfiniteQueryObserver<Page, Error>
type TestPages = DashboardPagesResult<readonly unknown[] | null>
type Harness = {
  fetchPage: jest.Mock<Promise<number[]>, [number, AbortSignal?]>
  refetch: jest.MockedFunction<Observer['refetch']>
  fetchNextPage: jest.MockedFunction<Observer['fetchNextPage']>
  observer: Observer
  render: () => TestPages
}

jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQueryClient: () => mockClient,
  useInfiniteQuery: (options: PageOptions) => mockInfiniteQuery(options),
}))
jest.mock('@portal/utils/requests', () => ({ LIBRARIES_API_BASE_PATH: '/api/v1', portalRequestJson: jest.fn() }))
jest.mock('@portal/routes/root/LibraryPage/useLibraryNextPageError', () => ({
  useLibraryNextPageError: jest.fn(
    jest.requireActual('@portal/routes/root/LibraryPage/useLibraryNextPageError').useLibraryNextPageError,
  ),
}))

const mockClient = new QueryClient({ logger: { ...console, error: jest.fn() } })
const mockInfiniteQuery = jest.fn<object, [PageOptions]>()
const queryKey = ['dashboard', 'pages']
const fullPage = Array.from({ length: 100 }, (_, index) => index)

afterEach(() => {
  mockClient.clear()
  jest.clearAllMocks()
})

test('retries an initial failure by reloading page zero', async () => {
  const error = new Error('Initial load failed')
  const { fetchPage, refetch, fetchNextPage, observer, render } = createHarness()
  fetchPage.mockRejectedValueOnce(error).mockResolvedValueOnce([1])
  await observer.refetch()
  const failed = render()
  expect(failed.error).toBe(error)
  expect(useLibraryNextPageError).toHaveLastReturnedWith(false)

  failed.retry()
  expect(refetch).toHaveBeenCalledTimes(1)
  expect(fetchNextPage).not.toHaveBeenCalled()
  await refetch.mock.results[0].value
  expect(render()).toMatchObject({ data: [1], error: null })
  expect(fetchPage.mock.calls.map(([page]) => page)).toEqual([0, 0])
})

test('keeps loaded rows and retries only the failed next page', async () => {
  const error = new Error('Next page failed')
  const { fetchPage, refetch, fetchNextPage, observer, render } = createHarness()
  fetchPage.mockResolvedValueOnce(fullPage).mockRejectedValueOnce(error).mockResolvedValueOnce([100])
  await observer.refetch()
  await observer.fetchNextPage()
  const failed = render()
  expect(failed).toMatchObject({ data: fullPage, error: error })
  expect(useLibraryNextPageError).toHaveLastReturnedWith(true)

  failed.retry()
  expect(fetchNextPage).toHaveBeenCalledWith({ cancelRefetch: false })
  expect(refetch).not.toHaveBeenCalled()
  await fetchNextPage.mock.results[0].value
  expect(render()).toMatchObject({ data: [...fullPage, 100], error: null, hasNextPage: false })
  expect(fetchPage.mock.calls.map(([page]) => page)).toEqual([0, 1, 1])
})

test('retries a failed refresh even when the loaded page is full', async () => {
  const error = new Error('Refresh failed')
  const { fetchPage, refetch, fetchNextPage, observer, render } = createHarness()
  fetchPage.mockResolvedValueOnce(fullPage).mockRejectedValueOnce(error).mockResolvedValueOnce([2])
  await observer.refetch()
  await observer.refetch()
  const failed = render()
  expect(failed).toMatchObject({ error: error, hasNextPage: true })
  expect(useLibraryNextPageError).toHaveLastReturnedWith(false)

  failed.retry()
  expect(refetch).toHaveBeenCalledTimes(1)
  expect(fetchNextPage).not.toHaveBeenCalled()
  await refetch.mock.results[0].value
  expect(render()).toMatchObject({ data: [2], error: null })
  expect(fetchPage.mock.calls.map(([page]) => page)).toEqual([0, 0, 0])
})

test('returns null and stops paging when a comparison is missing', async () => {
  jest.mocked(portalRequestJson).mockRejectedValueOnce(new HttpError('Missing content', '3413', 404))
  const { observer, render } = createHarness(() => useDashboardChangePages('d', 'v@1', 'classes'))
  await observer.refetch()

  expect(render()).toMatchObject({ data: null, error: null, hasNextPage: false })
  expect(observer.options.getNextPageParam?.(null, [null])).toBeUndefined()
})

function createHarness(usePages?: () => TestPages): Harness {
  const fetchPage = jest.fn<Promise<number[]>, [number, AbortSignal?]>()
  let observer!: Observer
  const refetch = jest.fn(() => observer.refetch())
  const fetchNextPage = jest.fn((options?: FetchNextPageOptions) => observer.fetchNextPage(options))
  mockInfiniteQuery.mockImplementation(options => {
    observer ??= new InfiniteQueryObserver(mockClient, options)
    return { ...observer.getCurrentResult(), refetch, fetchNextPage }
  })
  const options = { queryKey: queryKey, fetchPage: fetchPage, enabled: true }
  const useTestPages = usePages ?? (() => useDashboardPages(options))
  const render = (): TestPages => {
    let result!: TestPages
    renderToStaticMarkup(createElement(() => {
      result = useTestPages()
      return null
    }))
    return result
  }
  render()
  return { fetchPage, refetch, fetchNextPage, observer, render }
}
