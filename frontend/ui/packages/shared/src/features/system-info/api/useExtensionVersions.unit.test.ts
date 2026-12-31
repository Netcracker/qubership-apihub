import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { requestJson } from '../../../utils/requests'
import { SystemExtensionNames, useSystemExtensions } from '../../system-extensions/useSystemExtensions'
import { type ExtensionVersionState, useExtensionVersions } from './useExtensionVersions'

type VersionQuery = {
  queryKey: readonly string[]
  queryFn: () => Promise<unknown>
  enabled: boolean
}
type VersionResult = { data?: unknown; isError?: boolean; isSuccess?: boolean }
const mockUseQueries = jest.fn<VersionResult[], [{ queries: VersionQuery[] }]>()

jest.mock('@tanstack/react-query', () => ({
  useQueries: (options: { queries: VersionQuery[] }) => mockUseQueries(options),
}))
jest.mock('../../system-extensions/useSystemExtensions', () => ({
  ...jest.requireActual('../../system-extensions/useSystemExtensions'),
  useSystemExtensions: jest.fn(),
}))
jest.mock('../../../utils/requests', () => ({
  API_V1: '/api/v1',
  requestJson: jest.fn(),
}))

beforeEach(() => {
  jest.clearAllMocks()
  const { apiLinter, agentsBackend, librariesBackend } = SystemExtensionNames
  jest.mocked(useSystemExtensions).mockReturnValue(
    [apiLinter, agentsBackend, librariesBackend].map(name => ({
      name: name,
      pathPrefix: name,
      baseUrl: `http://${name}`,
    })),
  )
})

test('includes the extension prefix and endpoint in each version query key', () => {
  const { queries } = renderHook(true)
  expect(queries.map(query => query.queryKey)).toEqual([
    ['extension-version', 'api-linter', 'version'],
    ['extension-version', 'agents-backend', 'version'],
    ['extension-version', 'libraries-backend', 'info'],
  ])
})

test('requests system info once for both library versions and handles request errors locally', async () => {
  const { queries } = renderHook(true)
  await Promise.all(queries.map(query => query.queryFn()))
  const options = expect.objectContaining({ customErrorHandler: expect.any(Function) })
  expect(requestJson).toHaveBeenCalledTimes(3)
  expect(requestJson).toHaveBeenNthCalledWith(1, '/api-linter/api/v1/system/version', { method: 'get' }, options)
  expect(requestJson).toHaveBeenNthCalledWith(2, '/agents-backend/api/v1/system/version', { method: 'get' }, options)
  expect(requestJson).toHaveBeenNthCalledWith(3, '/libraries-backend/api/v1/system/info', { method: 'get' }, options)
  for (const [, , requestOptions] of jest.mocked(requestJson).mock.calls) {
    expect(requestOptions?.customErrorHandler?.(new Response(null, { status: 503 }))).toBeUndefined()
  }
})

test('reports the libraries backend and Java task consumer versions separately', () => {
  const { states } = renderHook(true, [
    { data: { version: '1.2.3' }, isSuccess: true },
    { data: { version: '1.3.0' }, isSuccess: true },
    { data: { backendVersion: '2.0.0', javaTaskConsumerVersion: '2.1.0' }, isSuccess: true },
  ])
  expect(states).toEqual([
    { name: 'api-linter', status: 'success', version: '1.2.3' },
    { name: 'agents-backend', status: 'success', version: '1.3.0' },
    { name: 'libraries-backend', status: 'success', version: '2.0.0' },
    { name: 'java-task-consumer', status: 'success', version: '2.1.0' },
  ])
})

test('distinguishes pending requests from null responses and missing version fields', () => {
  const { states } = renderHook(true, [
    { data: undefined, isSuccess: false },
    { data: null, isSuccess: true },
    { data: { backendVersion: '2.0.0' }, isSuccess: true },
  ])
  expect(states).toEqual([
    { name: 'api-linter', status: 'pending' },
    { name: 'agents-backend', status: 'error' },
    { name: 'libraries-backend', status: 'success', version: '2.0.0' },
    { name: 'java-task-consumer', status: 'error' },
  ])
})

test('reports both versions as errors when the libraries backend request fails', () => {
  jest.mocked(useSystemExtensions).mockReturnValue([
    { name: SystemExtensionNames.librariesBackend, pathPrefix: 'libraries-backend', baseUrl: 'http://libraries' },
  ])
  const { states } = renderHook(true, [{ isError: true }])
  expect(states).toEqual([
    { name: 'libraries-backend', status: 'error' },
    { name: 'java-task-consumer', status: 'error' },
  ])
})

test('disables every query until System Information opens', () => {
  expect(renderHook(false).queries.map(query => query.enabled)).toEqual([false, false, false])
  expect(renderHook(true).queries.map(query => query.enabled)).toEqual([true, true, true])
})

function renderHook(enabled: boolean, results: VersionResult[] = [{}, {}, {}]): {
  states: ExtensionVersionState[]
  queries: VersionQuery[]
} {
  mockUseQueries.mockReturnValueOnce(results)
  let states: ExtensionVersionState[] = []
  renderToStaticMarkup(createElement(() => {
    states = useExtensionVersions(enabled)
    return null
  }))
  const [{ queries }] = mockUseQueries.mock.calls.at(-1)!
  return { states, queries }
}
