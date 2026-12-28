import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { portalRequestJson } from '@portal/utils/requests'
import { useCatalogBuildStatus } from './useCatalogBuildStatus'

const mockQuery = jest.fn<object, [BuildQuery]>(() => ({}))

type BuildQuery = {
  enabled: boolean
  queryFn: (context: { signal: AbortSignal }) => Promise<unknown>
  refetchInterval: (data: { status: string }, query: { state: { status: string } }) => number | false
}

jest.mock('@tanstack/react-query', () => ({ useQuery: (query: BuildQuery) => mockQuery(query) }))
jest.mock('@portal/utils/requests', () => ({
  ...jest.requireActual('@portal/utils/requests'),
  portalRequestJson: jest.fn(),
}))

function getBuildQuery(id: string, buildId?: string): BuildQuery {
  renderToStaticMarkup(createElement(() => {
    useCatalogBuildStatus(id, buildId, 'build', build => build)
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

// Terminal build states and network failures must stop the poll.
test.each([['complete', 'success'], ['error', 'success'], ['running', 'error']])(
  'stops polling on build %s with query %s',
  (buildStatus, queryStatus) => {
    const { refetchInterval } = getBuildQuery('d', 'b')
    expect(refetchInterval({ status: buildStatus }, { state: { status: queryStatus } })).toBe(false)
  },
)
