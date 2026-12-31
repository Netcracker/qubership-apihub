import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { STATUS_REFETCH_INTERVAL } from '@netcracker/qubership-apihub-ui-shared/utils/requests'

import { portalRequestJson } from '@portal/utils/requests'

import { useCatalogBuildStatus } from './useCatalogBuildStatus'

const mockQuery = jest.fn<object, [BuildQuery]>(() => ({}))

type BuildQuery = {
  queryKey: readonly unknown[]
  enabled: boolean
  queryFn: (context: { signal: AbortSignal }) => Promise<unknown>
  refetchInterval: (data: { status: string }, query: { state: { status: string } }) => number | false
}

jest.mock('@tanstack/react-query', () => ({ useQuery: (query: BuildQuery) => mockQuery(query) }))
jest.mock('@portal/utils/requests', () => ({
  ...jest.requireActual('@portal/utils/requests'),
  portalRequestJson: jest.fn(),
}))

beforeEach(() => jest.clearAllMocks())

function getBuildQuery(id: string, buildId?: string, key: string | readonly unknown[] = 'build'): BuildQuery {
  renderToStaticMarkup(createElement(() => {
    useCatalogBuildStatus(id, buildId, key, build => build)
    return null
  }))
  return mockQuery.mock.calls.at(-1)![0]
}

test.each([['', 'b', false], ['d', undefined, false], ['d', 'b', true]] as const)(
  'enables polling for item %s and build %s only when both exist',
  (id, buildId, enabled) => {
    expect(getBuildQuery(id, buildId).enabled).toBe(enabled)
  },
)

test('rejects status data for a different build', async () => {
  jest.mocked(portalRequestJson).mockResolvedValueOnce({ buildId: 'other' })
  const { queryFn } = getBuildQuery('d', 'b')
  await expect(queryFn({ signal: new AbortController().signal })).rejects.toThrow('Unexpected build ID.')
})

test('uses an array query key as supplied and encodes the build ID', async () => {
  const buildId = 'build/1+2'
  const key = ['library-dashboard', 'd', 'publication', buildId]
  const build = { buildId: buildId, status: 'running' }
  jest.mocked(portalRequestJson).mockResolvedValueOnce(build)
  const query = getBuildQuery('d', buildId, key)
  const { signal } = new AbortController()

  expect(query.queryKey).toEqual(key)
  await expect(query.queryFn({ signal })).resolves.toEqual(build)
  expect(portalRequestJson).toHaveBeenCalledWith(
    '/builds/build%2F1%2B2/status',
    { method: 'GET' },
    expect.objectContaining({ suppressGlobalError: true }),
    signal,
  )
})

test.each(['none', 'running'])('continues polling a successful %s build status', status => {
  const { refetchInterval } = getBuildQuery('d', 'b')
  expect(refetchInterval({ status: status }, { state: { status: 'success' } })).toBe(STATUS_REFETCH_INTERVAL)
})

// Terminal build states and network failures must stop the poll.
test.each([['complete', 'success'], ['error', 'success'], ['running', 'error']])(
  'stops polling on build %s with query %s',
  (buildStatus, queryStatus) => {
    const { refetchInterval } = getBuildQuery('d', 'b')
    expect(refetchInterval({ status: buildStatus }, { state: { status: queryStatus } })).toBe(false)
  },
)
