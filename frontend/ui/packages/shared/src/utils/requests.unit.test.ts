import { FETCH_ERROR_EVENT, requestJson, requestVoid } from './requests'
import { HttpError } from './responses'

jest.mock('./security', () => ({
  handleAuthentication: jest.fn(),
  isTokenRefreshed: () => false,
}))

test.each([requestJson, requestVoid])('keeps inline errors and their parameters without a global event', async request => {
  const dispatch = jest.fn()
  const savedDispatch = Object.getOwnPropertyDescriptor(globalThis, 'dispatchEvent')
  Object.defineProperty(globalThis, 'dispatchEvent', { configurable: true, value: dispatch })
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
    Response.json(
      { message: 'Build $buildId is running', code: 'IMPORT_ALREADY_RUNNING', params: { buildId: 'build-1' } },
      { status: 409 },
    ),
  )

  try {
    const result = request('/versions', { method: 'POST' }, { suppressGlobalError: true })
    await expect(result).rejects.toBeInstanceOf(HttpError)
    await expect(result).rejects.toMatchObject({
      status: 409, code: 'IMPORT_ALREADY_RUNNING', message: 'Build build-1 is running', params: { buildId: 'build-1' },
    })
    expect(dispatch.mock.calls.some(([event]) => event.type === FETCH_ERROR_EVENT)).toBe(false)
  } finally {
    fetchMock.mockRestore()
    if (savedDispatch) {
      Object.defineProperty(globalThis, 'dispatchEvent', savedDispatch)
    } else {
      Reflect.deleteProperty(globalThis, 'dispatchEvent')
    }
  }
})

test('returns a typed error for an HTML gateway response', async () => {
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response('<html>Unavailable</html>', { status: 503, statusText: 'Service Unavailable' }),
  )
  try {
    await expect(requestJson('/versions', undefined, { suppressGlobalError: true })).rejects.toMatchObject({
      status: 503, message: 'Service Unavailable', code: '',
    })
  } finally {
    fetchMock.mockRestore()
  }
})
