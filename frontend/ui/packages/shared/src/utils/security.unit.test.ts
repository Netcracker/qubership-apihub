import type { SystemConfigurationDto } from '../types/system-configuration'
import type * as security from './security'

const ORIGIN = 'http://localhost'
const START_ENDPOINT = '/api/v1/login/sso/sso'
const REDIRECT_TIMEOUT = 30 * 1000

const SYSTEM_CONFIGURATION: Pick<SystemConfigurationDto, 'authConfig'> = {
  authConfig: {
    autoLogin: false,
    identityProviders: [{
      id: 'sso',
      type: 'external',
      displayName: 'SSO',
      imageSvg: '',
      loginStartEndpoint: START_ENDPOINT,
    }],
  },
}

const RENEWED_SESSION = { ok: true, type: 'basic' }
const SIGN_IN_REDIRECT = { ok: false, type: 'opaqueredirect', url: `${ORIGIN}${START_ENDPOINT}?redirectUri=${ORIGIN}/` }

const fetchMock = jest.fn()
const replaceLocation = jest.fn()

beforeEach(() => {
  // The attempt under way is a variable of the module, and a case can leave one pending
  jest.resetModules()
  fetchMock.mockReset()
  replaceLocation.mockReset()
  setGlobals({ fetch: fetchMock })
})

afterEach(() => {
  jest.useRealTimers()
})

describe('handleAuthentication on a page', () => {
  beforeEach(() => {
    const window = { stop: jest.fn() }
    setGlobals({
      window: window,
      self: window,
      WorkerGlobalScope: undefined,
      location: { origin: ORIGIN, href: `${ORIGIN}/`, pathname: '/', search: '', replace: replaceLocation },
      sessionStorage: { getItem: () => JSON.stringify(SYSTEM_CONFIGURATION) },
      localStorage: { getItem: () => 'sso' },
    })
  })

  test('shares one renewal between parallel requests', async () => {
    const { handleAuthentication } = await importSecurity()
    fetchMock.mockResolvedValue(RENEWED_SESSION)

    const results = await Promise.all([handleAuthentication(401), handleAuthentication(401)])

    expect(results).toStrictEqual(['token-refreshed', 'token-refreshed'])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toContain(START_ENDPOINT)
  })

  test('renews again after the renewal has ended', async () => {
    const { handleAuthentication } = await importSecurity()
    fetchMock.mockResolvedValue(RENEWED_SESSION)
    await Promise.all([handleAuthentication(401), handleAuthentication(401)])

    await handleAuthentication(401)

    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  test('starts no second sign-in while the page is leaving', async () => {
    const { handleAuthentication } = await importSecurity()
    jest.useFakeTimers()
    fetchMock.mockResolvedValue(SIGN_IN_REDIRECT)
    const results: (security.TokenRefreshResult | undefined)[] = []
    const collectResult = (result: security.TokenRefreshResult | undefined): number => results.push(result)

    handleAuthentication(401).then(collectResult)
    await jest.advanceTimersByTimeAsync(REDIRECT_TIMEOUT / 2)
    handleAuthentication(401).then(collectResult)
    await jest.advanceTimersByTimeAsync(REDIRECT_TIMEOUT / 2 - 1)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(replaceLocation).toHaveBeenCalledTimes(1)
    expect(results).toStrictEqual([])
  })

  test('starts a new sign-in when the page did not leave', async () => {
    const { handleAuthentication } = await importSecurity()
    jest.useFakeTimers()
    fetchMock.mockResolvedValue(SIGN_IN_REDIRECT)
    const waitingRequests = [handleAuthentication(401), handleAuthentication(401)]
    await jest.advanceTimersByTimeAsync(REDIRECT_TIMEOUT)

    handleAuthentication(401)

    expect(await Promise.all(waitingRequests)).toStrictEqual(['token-refreshed', 'token-refreshed'])
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})

describe('handleAuthentication in a worker', () => {
  test('passes a 401 to the page', async () => {
    class WorkerScope {}
    setGlobals({ WorkerGlobalScope: WorkerScope, self: new WorkerScope() })
    const { handleAuthentication, initWorkerAuthentication } = await importSecurity()
    const handlePageAuthentication = jest.fn().mockResolvedValue('token-refreshed')
    initWorkerAuthentication(handlePageAuthentication)

    expect(await handleAuthentication(401)).toBe('token-refreshed')
    expect(await handleAuthentication(403)).toBeUndefined()

    expect(handlePageAuthentication).toHaveBeenCalledTimes(1)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

function importSecurity(): Promise<typeof security> {
  return import('./security')
}

// The tests run in Node, which lacks the globals of a page and of a worker
function setGlobals(globals: Record<string, unknown>): void {
  Object.entries(globals).forEach(([name, value]) => {
    Object.defineProperty(globalThis, name, { value: value, configurable: true, writable: true })
  })
}
