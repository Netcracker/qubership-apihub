import {
  InfiniteQueryObserver,
  QueryClient,
  type UseInfiniteQueryOptions,
  type UseQueryOptions,
} from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import type { DashboardClass } from '@portal/entities/libraryDashboards'
import { DEFAULT_PAGE_SIZE } from '@portal/utils/pagination'
import { portalRequestJson } from '@portal/utils/requests'

import { useDashboardClassDetails, useDashboardClassPages } from './useDashboardClasses'

type ClassPageOptions = UseInfiniteQueryOptions<DashboardClass[], Error>
const mockInfiniteQuery = jest.fn<object, [ClassPageOptions]>(() => ({}))
const mockQuery = jest.fn<object, [UseQueryOptions]>(() => ({}))
const mockClient = new QueryClient()

jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQueryClient: () => mockClient,
  useInfiniteQuery: (options: ClassPageOptions) => mockInfiniteQuery(options),
  useQuery: (options: UseQueryOptions) => mockQuery(options),
}))

jest.mock('@portal/utils/requests', () => ({ LIBRARIES_API_BASE_PATH: '/api/v1', portalRequestJson: jest.fn() }))

const request = jest.mocked(portalRequestJson)
const source: DashboardClass = {
  classId: 'A',
  kind: 'class',
  qualifiedName: 'A',
  modifiers: [],
  deprecated: false,
  methodCount: 0,
  constructorCount: 0,
  fieldCount: 0,
  dashboardId: 'd',
  libraryId: 'l',
  version: '1',
  paths: null,
  usedBy: null,
}
const normalizedSource = { ...source, paths: [], usedBy: [] }

beforeEach(() => jest.clearAllMocks())

function getClassPageOptions(): ClassPageOptions {
  renderToStaticMarkup(createElement(() => {
    useDashboardClassPages('d', 'v@1', false)
    return null
  }))
  return mockInfiniteQuery.mock.calls[0][0]
}

test('requests one class page at a time and stops after a short page', async () => {
  request.mockResolvedValueOnce({ classes: Array(DEFAULT_PAGE_SIZE).fill(source) })
    .mockResolvedValueOnce({ classes: [source] })
  const client = new QueryClient()
  try {
    const options = getClassPageOptions()
    const observer = new InfiniteQueryObserver(client, options)
    const first = await observer.refetch()

    expect(first.data?.pages).toEqual([Array(DEFAULT_PAGE_SIZE).fill(normalizedSource)])
    expect(observer.getCurrentResult().hasNextPage).toBe(true)
    expect(request.mock.calls.map(([url]) => url)).toEqual([
      '/dashboards/d/versions/v%401/classes?limit=100&page=0&usedOnly=false',
    ])

    const next = await observer.fetchNextPage()

    expect(next.data?.pages[1]).toEqual([normalizedSource])
    expect(next.hasNextPage).toBe(false)
    expect(request.mock.calls[1][0]).toBe('/dashboards/d/versions/v%401/classes?limit=100&page=1&usedOnly=false')
    expect(options.getNextPageParam?.([normalizedSource], [[normalizedSource]])).toBeUndefined()
  } finally {
    client.clear()
  }
})

test('keeps the loaded class page when the next page fails', async () => {
  const error = new Error('Next page is unavailable')
  request.mockResolvedValueOnce({ classes: Array(DEFAULT_PAGE_SIZE).fill(source) }).mockRejectedValueOnce(error)
  const client = new QueryClient({ logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn() } })
  try {
    const observer = new InfiniteQueryObserver(client, getClassPageOptions())
    await observer.refetch()

    const next = await observer.fetchNextPage()

    expect(next.error).toBe(error)
    expect(next.data?.pages).toEqual([Array(DEFAULT_PAGE_SIZE).fill(normalizedSource)])
    expect(next.hasNextPage).toBe(true)
    expect(next.isFetchingNextPage).toBe(false)
  } finally {
    client.clear()
  }
})

test('treats null classes as an empty page', async () => {
  request.mockResolvedValueOnce({ classes: null })
  const client = new QueryClient()
  try {
    const observer = new InfiniteQueryObserver(client, getClassPageOptions())

    const result = await observer.refetch()

    expect(result.data?.pages).toEqual([[]])
    expect(observer.getCurrentResult().hasNextPage).toBe(false)
  } finally {
    client.clear()
  }
})

test('disables the class detail query without a class ID', () => {
  renderToStaticMarkup(createElement(() => {
    useDashboardClassDetails('d', 'v@1', true, '')
    return null
  }))

  expect(mockQuery).toHaveBeenCalledWith(expect.objectContaining({ enabled: false }))
  expect(request).not.toHaveBeenCalled()
})
