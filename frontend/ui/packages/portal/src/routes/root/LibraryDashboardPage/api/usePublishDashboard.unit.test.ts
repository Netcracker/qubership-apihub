import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import type { DashboardPublication } from '@portal/entities/libraryDashboards'
import { portalRequestJson } from '@portal/utils/requests'

import { usePublishDashboard } from './usePublishDashboard'

type PublishMutation = {
  mutationFn: (draft: DashboardPublication) => Promise<{ buildId: string }>
  onSuccess: (result: { buildId: string }) => void
  onError: (error: Error) => Promise<void>
}
const mockMutation = jest.fn<object, [PublishMutation]>()
const mockReset = jest.fn()
const draft: DashboardPublication = { version: 'v', status: 'draft', references: [] }

jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useMutation: (options: PublishMutation) => mockMutation(options),
}))
jest.mock('@portal/utils/requests', () => ({
  LIBRARIES_API_BASE_PATH: '/libraries-backend/api/v1',
  portalRequestJson: jest.fn(),
}))

beforeEach(() => jest.clearAllMocks())

test('resets the previous error before publishing and reports the new build ID', async () => {
  const client = new QueryClient()
  const onStart = jest.fn()
  const mutate = jest.fn()
  mockMutation.mockReturnValue({ mutate: mutate, reset: mockReset })
  jest.mocked(portalRequestJson).mockResolvedValueOnce({ buildId: 'build' })
  renderToStaticMarkup(createElement(
    QueryClientProvider,
    { client: client },
    createElement(() => {
      const mutation = usePublishDashboard('d', onStart)
      mutation.publish(draft)
      return null
    }),
  ))
  expect(mockReset).toHaveBeenCalledTimes(1)
  expect(mutate).toHaveBeenCalledWith(draft)
  expect(mockReset.mock.invocationCallOrder[0]).toBeLessThan(mutate.mock.invocationCallOrder[0])
  const [[{ mutationFn, onSuccess }]] = mockMutation.mock.calls

  onSuccess(await mutationFn(draft))

  expect(portalRequestJson).toHaveBeenCalledWith(
    '/dashboards/d/publish',
    expect.objectContaining({ method: 'POST', body: JSON.stringify(draft) }),
    expect.objectContaining({ suppressGlobalError: true }),
  )
  expect(onStart).toHaveBeenCalledWith('build')
  client.clear()
})

test.each(
  [
    ['3412', true],
    ['3411', false],
  ] as const,
)('refreshes cached dashboard data for error %s only on a publication conflict', async (code, refresh) => {
  const client = new QueryClient()
  const queryKey = ['library-dashboard', 'd']
  const versionsKey = [...queryKey, 'versions']
  client.setQueryData(versionsKey, 'old data')
  const removeQueries = jest.spyOn(client, 'removeQueries')
  const invalidateQueries = jest.spyOn(client, 'invalidateQueries')
  mockMutation.mockReturnValue({})
  renderToStaticMarkup(createElement(
    QueryClientProvider,
    { client: client },
    createElement(() => {
      usePublishDashboard('d', jest.fn())
      return null
    }),
  ))
  const [[{ onError }]] = mockMutation.mock.calls

  await onError(new HttpError('Conflict', code, 409))

  if (refresh) {
    expect(removeQueries).toHaveBeenCalledWith(expect.objectContaining({ queryKey: queryKey, type: 'inactive' }))
    expect(invalidateQueries).toHaveBeenCalledWith(expect.objectContaining({ queryKey: queryKey }))
    expect(removeQueries.mock.invocationCallOrder[0]).toBeLessThan(invalidateQueries.mock.invocationCallOrder[0])
    expect(client.getQueryData(versionsKey)).toBeUndefined()
  } else {
    expect(removeQueries).not.toHaveBeenCalled()
    expect(invalidateQueries).not.toHaveBeenCalled()
    expect(client.getQueryData(versionsKey)).toBe('old data')
  }
  client.clear()
})
