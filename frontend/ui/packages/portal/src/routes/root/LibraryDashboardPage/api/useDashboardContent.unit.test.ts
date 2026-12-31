import { QueryClient, QueryClientProvider, QueryObserver, type QueryObserverResult } from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import { portalRequestJson } from '@portal/utils/requests'

import { useInvalidateDashboard } from './useDashboard'
import { getDashboardContent, useDashboardContent } from './useDashboardContent'

jest.mock('@portal/utils/requests', () => ({ LIBRARIES_API_BASE_PATH: '/api/v1', portalRequestJson: jest.fn() }))

const missing = new HttpError('missing', '3413', 404)

beforeEach(() => jest.mocked(portalRequestJson).mockReset())

test('treats a missing jdeps report as an empty result', async () => {
  jest.mocked(portalRequestJson).mockRejectedValueOnce(missing)
  await expect(getDashboardContent('d', 'v@1', 'jdeps')).resolves.toBeNull()
})

test.each(
  [
    { section: 'jdeps', error: new HttpError('unavailable', '3410', 404) },
    { section: 'jdeps', error: new HttpError('server error', '3413', 500) },
    { section: 'references', error: missing },
  ] as const,
)('preserves $section errors for $error.status and code $error.code', async ({ section, error }) => {
  jest.mocked(portalRequestJson).mockRejectedValueOnce(error)
  await expect(getDashboardContent('d', 'v@1', section)).rejects.toBe(error)
})

test('keeps a missing report cached throughout dashboard invalidation', async () => {
  const client = new QueryClient()
  let invalidateDashboard: ReturnType<typeof useInvalidateDashboard>
  renderToStaticMarkup(createElement(
    QueryClientProvider,
    { client },
    createElement(() => {
      useDashboardContent('d', 'v@1', 'jdeps')
      invalidateDashboard = useInvalidateDashboard()
      return null
    }),
  ))

  const [query] = client.getQueryCache().getAll()
  const observer = new QueryObserver(client, { ...query.options, refetchOnMount: false })
  jest.mocked(portalRequestJson).mockRejectedValueOnce(missing)
  const initial = await observer.refetch()
  expect(initial).toMatchObject({ status: 'success', data: null, isInitialLoading: false })

  const transitions: QueryObserverResult[] = []
  const unsubscribe = observer.subscribe(result => transitions.push(result))
  try {
    jest.mocked(portalRequestJson).mockRejectedValueOnce(missing)
    const refresh = invalidateDashboard!('d')
    expect(observer.getCurrentResult().isFetching).toBe(true)
    await refresh
    expect(portalRequestJson).toHaveBeenCalledTimes(2)
    expect(observer.getCurrentResult()).toMatchObject({ status: 'success', isFetching: false })
    expect(transitions.length).toBeGreaterThanOrEqual(2)
    for (const state of transitions) {
      expect(state).toMatchObject({ data: null, isInitialLoading: false })
    }
  } finally {
    unsubscribe()
    client.clear()
  }
})
