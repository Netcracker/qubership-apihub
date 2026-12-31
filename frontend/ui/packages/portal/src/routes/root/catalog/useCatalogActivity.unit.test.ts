import {
  InfiniteQueryObserver,
  QueryClient,
  type UseInfiniteQueryOptions,
  type UseInfiniteQueryResult,
} from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import type { CatalogActivityHistoryDto, CatalogActivityItemDto } from '@portal/entities/libraryActivities'
import { portalRequestJson } from '@portal/utils/requests'

import { useCatalogActivity } from './useCatalogActivity'

jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQueryClient: () => mockClient,
  useInfiniteQuery: (options: UseInfiniteQueryOptions<CatalogActivityHistoryDto, Error>) => mockQuery(options),
}))
jest.mock('@portal/utils/requests', () => ({
  ...jest.requireActual('@portal/utils/requests'),
  portalRequestJson: jest.fn(),
}))

type QueryResult = Pick<
  UseInfiniteQueryResult<CatalogActivityHistoryDto, Error>,
  'data' | 'isInitialLoading' | 'isFetching' | 'isFetchingNextPage' | 'hasNextPage' | 'fetchNextPage' | 'refetch' | 'error'
>

const mockClient = new QueryClient()
const mockQuery = jest.fn<QueryResult, [UseInfiniteQueryOptions<CatalogActivityHistoryDto, Error>]>(() => ({
  data: undefined,
  isInitialLoading: false,
  isFetching: false,
  isFetchingNextPage: false,
  hasNextPage: undefined,
  fetchNextPage: jest.fn(),
  refetch: jest.fn(),
  error: null,
}))

const event: CatalogActivityItemDto = {
  date: '2026-01-01T00:00:00Z',
  principal: { id: 'user', type: 'user', name: 'User' },
  catalogItemId: 'library',
  kind: 'library',
  catalogItemName: 'Library',
  eventType: 'create_library',
}

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(portalRequestJson).mockReset()
})

// Activity requests encode library IDs and filters and default to page zero with 100 events.
test('requests page zero with the default limit and preserves encoded library IDs and filters', async () => {
  renderToStaticMarkup(createElement(() => {
    useCatalogActivity({
      catalogItemId: 'group/library',
      textFilter: 'a & b',
      types: ['new_version', 'library_members'],
      enabled: true,
    })
    return null
  }))
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  jest.mocked(portalRequestJson).mockResolvedValue({ events: [] })
  try {
    await client.fetchInfiniteQuery(mockQuery.mock.calls[0][0])
    const [[path]] = jest.mocked(portalRequestJson).mock.calls
    const url = new URL(String(path), 'http://localhost')
    expect(url.pathname).toBe('/catalog/group%2Flibrary/activity')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      textFilter: 'a & b',
      types: 'new_version,library_members',
      limit: '100',
      page: '0',
    })
  } finally {
    client.clear()
  }
})

// Full activity batches advance the page index; a short or empty batch ends pagination.
test('advances zero-based pages after full batches and stops after a short or empty batch', async () => {
  renderToStaticMarkup(createElement(() => {
    useCatalogActivity({ catalogItemId: 'w/d+', limit: 2, enabled: true })
    return null
  }))
  const pages = [{ events: [event, event] }, { events: [event, event] }, { events: [event] }]
  jest.mocked(portalRequestJson)
    .mockResolvedValueOnce(pages[0])
    .mockResolvedValueOnce(pages[1])
    .mockResolvedValueOnce(pages[2])
  const [[options]] = mockQuery.mock.calls
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const observer = new InfiniteQueryObserver(client, options)
  try {
    expect((await observer.fetchNextPage()).hasNextPage).toBe(true)
    expect((await observer.fetchNextPage()).hasNextPage).toBe(true)
    const result = await observer.fetchNextPage()
    expect(jest.mocked(portalRequestJson).mock.calls[0][0]).toContain('/catalog/w%2Fd%2B/activity?')
    expect(result.data?.pages).toEqual(pages)
    expect(result.hasNextPage).toBe(false)
    expect(
      jest.mocked(portalRequestJson).mock.calls.map(([path]) => {
        const params = new URL(String(path), 'http://localhost').searchParams
        return [params.get('limit'), params.get('page')]
      }),
    ).toEqual([['2', '0'], ['2', '1'], ['2', '2']])
    expect(options.getNextPageParam?.({ events: [] }, pages)).toBeUndefined()
  } finally {
    client.clear()
  }
})

// Fetching another page preserves the order and visibility of previously loaded activities.
test('keeps all loaded activities visible while fetching the next page', () => {
  const olderEvent = { ...event, date: '2025-12-31T00:00:00Z' }
  const fetchNextPage = jest.fn()
  const refetch = jest.fn()
  mockQuery.mockReturnValueOnce({
    data: { pages: [{ events: [event] }, { events: [olderEvent] }], pageParams: [0, 1] },
    isInitialLoading: false,
    isFetching: true,
    isFetchingNextPage: true,
    hasNextPage: true,
    fetchNextPage: fetchNextPage,
    refetch: refetch,
    error: null,
  })
  const results: ReturnType<typeof useCatalogActivity>[] = []
  renderToStaticMarkup(createElement(() => {
    results.push(useCatalogActivity({ catalogItemId: 'library', enabled: true }))
    return null
  }))
  expect(results[0]).toEqual({
    activities: [event, olderEvent],
    isLoading: false,
    isFetching: true,
    isFetchNextPageError: false,
    isFetchingNextPage: true,
    hasNextPage: true,
    fetchNextPage: expect.any(Function),
    refetch: expect.any(Function),
    error: null,
  })
  results[0].fetchNextPage()
  expect(fetchNextPage).toHaveBeenCalledWith({ cancelRefetch: false })
  results[0].refetch()
  expect(refetch).toHaveBeenCalledWith()
})
