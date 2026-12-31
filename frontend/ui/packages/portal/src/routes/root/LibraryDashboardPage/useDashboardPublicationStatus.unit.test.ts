import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query'
import { createElement, type EffectCallback } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import type { DashboardBuildStatusDto } from '@portal/entities/libraries'
import { portalRequestJson } from '@portal/utils/requests'

import { useInvalidateDashboard } from './api/useDashboard'
import { useDashboardPublicationStatus } from './useDashboardPublicationStatus'

type StatusQuery = {
  queryKey: readonly unknown[]
  enabled: boolean
  queryFn: (context: { signal: AbortSignal }) => Promise<unknown>
}
const mockQuery = jest.fn<object, [StatusQuery]>()
const mockEffect = jest.fn<void, [EffectCallback]>()
const mockSetState = jest.fn()
const mockInvalidateLibraries = jest.fn<Promise<void>, []>()
const mockShowError = jest.fn()
let mockState: unknown

jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useEffect: (effect: EffectCallback) => mockEffect(effect),
  useState: () => [mockState, mockSetState],
}))
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQuery: (options: StatusQuery) => mockQuery(options),
}))
jest.mock('../useLibraries', () => ({ useInvalidateLibraries: () => mockInvalidateLibraries }))
jest.mock('@portal/routes/root/BasePage/Notification', () => ({
  useShowErrorNotification: () => mockShowError,
}))
jest.mock('@portal/utils/requests', () => ({
  LIBRARIES_API_BASE_PATH: '/libraries-backend/api/v1',
  portalRequestJson: jest.fn(),
}))

const completedBuild: DashboardBuildStatusDto = {
  buildId: 'build',
  buildType: 'publish-dashboard',
  dashboardId: 'd',
  version: 'v',
  status: 'complete',
  message: '',
}

beforeEach(() => {
  jest.clearAllMocks()
  mockState = undefined
  mockInvalidateLibraries.mockResolvedValue(undefined)
})

test.each([{ buildType: 'import' }, { dashboardId: 'another' }])(
  'rejects a publication build with mismatched fields %j',
  async fields => {
    const client = new QueryClient()
    jest.mocked(portalRequestJson).mockResolvedValueOnce({ ...completedBuild, ...fields })
    renderStatus(client, {}, {}, 'build')
    const [[{ queryFn }]] = mockQuery.mock.calls
    await expect(queryFn({ signal: new AbortController().signal })).rejects.toThrow(
      'This build belongs to another item.',
    )
    client.clear()
  },
)

test.each([
  { outcome: 'succeeds', refreshFails: false },
  { outcome: 'rejects', refreshFails: true },
])('resolves the pin when cache refresh $outcome', async ({ refreshFails }) => {
  const client = new QueryClient()
  const invalidateQueries = jest.spyOn(client, 'invalidateQueries')
  if (refreshFails) {
    mockInvalidateLibraries.mockRejectedValueOnce(new Error('Cache refresh failed'))
  }
  jest.mocked(portalRequestJson).mockResolvedValueOnce({
    revisions: [{ version: 'v@1', buildId: 'other' }, { version: 'v@2', buildId: 'build' }],
  })
  renderStatus(client, { data: completedBuild }, {}, 'build')
  const [[buildQuery], [pinQuery]] = mockQuery.mock.calls
  expect(buildQuery.queryKey).toEqual(['library-dashboard', 'd', 'publication', 'build'])
  expect(pinQuery.queryKey).toEqual(['library-dashboard', 'd', 'publication-pin', 'build'])
  expect(pinQuery.enabled).toBe(true)
  const pin = await pinQuery.queryFn({ signal: new AbortController().signal })
  expect(pin).toBe('v@2')
  expect(invalidateQueries).not.toHaveBeenCalled()
  expect(mockInvalidateLibraries).not.toHaveBeenCalled()

  renderStatus(client, { data: completedBuild }, { data: pin }, 'build')
  const handled = new Promise<void>(resolve => {
    mockSetState.mockImplementationOnce(value => {
      mockState = value
      resolve()
    })
  })
  mockEffect.mock.calls.forEach(([effect]) => effect())
  await handled

  expect(invalidateQueries).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ['library-dashboard', 'd'] }))
  expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['library', 'd', 'activity'] })
  if (refreshFails) {
    expect(mockShowError).toHaveBeenCalledWith({ message: 'Cache refresh failed' })
  } else {
    expect(mockShowError).not.toHaveBeenCalled()
  }
  mockEffect.mock.calls.at(-1)?.[0]()
  expect(mockInvalidateLibraries).toHaveBeenCalledTimes(1)
  expect(renderStatus(client, { data: completedBuild }, { data: pin }, 'build')).toEqual({
    pin: 'v@2',
    error: undefined,
  })
  client.clear()
})

test('refreshes dashboard data while preserving active and inactive publication queries', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { refetchOnMount: false } } })
  const dashboardKey = ['library-dashboard', 'd']
  const versionsKey = [...dashboardKey, 'versions']
  const inactiveVersionKey = [...dashboardKey, 'version', 'v@1']
  const publicationKey = [...dashboardKey, 'publication', 'build']
  const pinKey = [...dashboardKey, 'publication-pin', 'build']
  const inactivePublicationKeys = [
    [...dashboardKey, 'publication', 'previous'],
    [...dashboardKey, 'publication-pin', 'previous'],
  ]
  const activeKeys = [dashboardKey, versionsKey, publicationKey, pinKey]
  for (const key of [...activeKeys, inactiveVersionKey, ...inactivePublicationKeys]) {
    client.setQueryData(key, 'cached')
  }
  const subscriptions = activeKeys.map(queryKey =>
    new QueryObserver(client, {
      queryKey: queryKey,
      queryFn: async () => 'refetched',
    }).subscribe(() => undefined),
  )
  let invalidateDashboard!: ReturnType<typeof useInvalidateDashboard>
  renderToStaticMarkup(createElement(
    QueryClientProvider,
    { client: client },
    createElement(() => {
      invalidateDashboard = useInvalidateDashboard()
      return null
    }),
  ))

  try {
    await invalidateDashboard('d')

    expect(client.getQueryData(dashboardKey)).toBe('refetched')
    expect(client.getQueryData(versionsKey)).toBe('refetched')
    expect(client.getQueryData(inactiveVersionKey)).toBeUndefined()
    for (const key of [publicationKey, pinKey, ...inactivePublicationKeys]) {
      expect(client.getQueryData(key)).toBe('cached')
      expect(client.getQueryState(key)?.isInvalidated).toBe(false)
    }
  } finally {
    subscriptions.forEach(unsubscribe => unsubscribe())
    client.clear()
  }
})

test('hides cached pin data when there is no build ID', () => {
  const client = new QueryClient()
  expect(renderStatus(client, {}, { data: 'v@2' }, undefined)).toEqual({ pin: undefined, error: undefined })
  client.clear()
})

test.each(
  [
    [new Error('Build lookup failed'), new Error('Revision lookup failed'), 'Build lookup failed'],
    [null, new Error('Revision lookup failed'), 'Revision lookup failed'],
    [null, null, 'Build failed'],
  ] as const,
)('reports the highest priority publication error as %s / %s', (buildError, pinError, message) => {
  const client = new QueryClient()
  const build = { data: { ...completedBuild, status: 'error', message: 'Build failed' }, error: buildError }
  expect(renderStatus(client, build, { error: pinError }, 'build')).toEqual({ pin: undefined, error: message })
  client.clear()
})

function renderStatus(
  client: QueryClient,
  build: object,
  pin: object,
  buildId: string | undefined,
): ReturnType<typeof useDashboardPublicationStatus> {
  mockQuery.mockReturnValueOnce(build).mockReturnValueOnce(pin)
  mockEffect.mockClear()
  let status!: ReturnType<typeof useDashboardPublicationStatus>
  renderToStaticMarkup(createElement(
    QueryClientProvider,
    { client: client },
    createElement(() => {
      status = useDashboardPublicationStatus('d', buildId)
      return null
    }),
  ))
  return status
}
