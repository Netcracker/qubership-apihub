import { QueryClient } from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { portalRequestJson } from '@portal/utils/requests'

import {
  getDashboardVersions,
  getDashboardVersionsPage,
  getLatestDashboardVersion,
  useDashboardVersion,
  useDashboardVersionPages,
} from './useDashboardVersions'

type VersionQuery = { queryFn: (context: { signal: AbortSignal }) => Promise<unknown> }
const mockQuery = jest.fn<object, [VersionQuery]>(() => ({}))
type VersionPageQuery = {
  getNextPageParam: (lastPage: readonly unknown[], pages: readonly (readonly unknown[])[]) => number | undefined
}
const mockInfiniteQuery = jest.fn<object, [VersionPageQuery]>(() => ({}))
const mockClient = new QueryClient()

jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQueryClient: () => mockClient,
  useInfiniteQuery: (options: VersionPageQuery) => mockInfiniteQuery(options),
  useQuery: (options: VersionQuery) => mockQuery(options),
}))

jest.mock('@portal/utils/requests', () => ({
  LIBRARIES_API_BASE_PATH: '/libraries-backend/api/v1',
  portalRequestJson: jest.fn(),
}))

const request = jest.mocked(portalRequestJson)

beforeEach(() => jest.clearAllMocks())

test('requests a single version page with the status and text filters', async () => {
  request.mockResolvedValueOnce({ versions: [{ version: 'v@1', labels: null }] })
    .mockResolvedValueOnce({ versions: null })
  const filters = { status: 'draft', textFilter: 'a+b' } as const
  const { signal } = new AbortController()

  await expect(getDashboardVersionsPage('d', filters, 0, signal)).resolves.toEqual([{ version: 'v@1', labels: [] }])
  await expect(getDashboardVersionsPage('d', filters, 1, signal)).resolves.toEqual([])
  expect(request.mock.calls.map(([url]) => url)).toEqual([
    '/dashboards/d/versions?limit=100&page=0&status=draft&textFilter=a%2Bb',
    '/dashboards/d/versions?limit=100&page=1&status=draft&textFilter=a%2Bb',
  ])
  expect(request.mock.calls[1][3]).toBe(signal)
})

test('continues loading versions after a full page and stops after a short page', () => {
  renderToStaticMarkup(createElement(() => {
    useDashboardVersionPages('d')
    return null
  }))
  const [[{ getNextPageParam }]] = mockInfiniteQuery.mock.calls
  const full = Array(100).fill({ version: 'v@1' })

  expect(getNextPageParam(full, [full])).toBe(1)
  expect(getNextPageParam(full, [full, full])).toBe(2)
  expect(getNextPageParam([], [full, []])).toBeUndefined()
})

test('loads the latest dashboard version with a single request', async () => {
  request.mockResolvedValueOnce({ versions: [{ version: 'v@2', labels: null }] })
  const { signal } = new AbortController()

  await expect(getLatestDashboardVersion('d', signal)).resolves.toEqual({ version: 'v@2', labels: [] })
  expect(request).toHaveBeenCalledTimes(1)
  expect(request).toHaveBeenCalledWith(
    '/dashboards/d/versions?limit=1&page=0',
    { method: 'GET' },
    expect.objectContaining({ suppressGlobalError: true }),
    signal,
  )
})

test('returns no latest dashboard version when the version list is null', async () => {
  request.mockResolvedValueOnce({ versions: null })

  await expect(getLatestDashboardVersion('d')).resolves.toBeUndefined()
})

// A full page requires another request even when all labels are null.
test('reads version pages and normalizes labels', async () => {
  request.mockResolvedValueOnce({ versions: Array(100).fill({ labels: null }) }).mockResolvedValueOnce({
    versions: [{ version: 'v@1' }],
  })
  const versions = await getDashboardVersions('d', { status: 'draft', textFilter: 'a+b' })
  expect(versions).toHaveLength(101)
  expect(versions[0].labels).toEqual([])
  expect(request.mock.calls.at(-1)?.[0]).toBe('/dashboards/d/versions?limit=100&page=1&status=draft&textFilter=a%2Bb')
})

// History uses the bare name and a different envelope.
test('loads revisions and preserves missing revision errors', async () => {
  request.mockResolvedValueOnce({ revisions: [{ version: 'a+b@2' }] }).mockRejectedValueOnce({ code: '3410' })
  expect(await getDashboardVersions('d', { name: 'a+b' })).toMatchObject([{ version: 'a+b@2' }])
  expect(request.mock.calls.at(-1)?.[0]).toBe('/dashboards/d/versions/a%2Bb/revisions?limit=100&page=0')
  await expect(getDashboardVersions('d', { name: 'a+b' })).rejects.toMatchObject({ code: '3410' })
})

test.each(
  [
    [{ versions: null }, {}],
    [{ revisions: null }, { name: 'v' }],
  ] as const,
)('treats %j as an empty page', async (response, filters) => {
  request.mockResolvedValueOnce(response)
  await expect(getDashboardVersions('d', filters)).resolves.toEqual([])
})

test('normalizes null labels on a single dashboard version', async () => {
  request.mockResolvedValueOnce({ version: 'v@1', labels: null })
  renderToStaticMarkup(createElement(() => {
    useDashboardVersion('d', 'v@1')
    return null
  }))
  const [[{ queryFn }]] = mockQuery.mock.calls

  await expect(queryFn({ signal: new AbortController().signal })).resolves.toEqual({ version: 'v@1', labels: [] })
})
