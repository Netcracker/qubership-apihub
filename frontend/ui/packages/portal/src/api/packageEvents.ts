import { API_V1 } from '@netcracker/qubership-apihub-ui-shared/utils/requests'
import { handleAuthentication, isTokenRefreshed } from '@netcracker/qubership-apihub-ui-shared/utils/security'
import type { Key } from '@netcracker/qubership-apihub-ui-shared/utils/types'
import type { SseFrame } from '../utils/sse'
import { splitSseFrames } from '../utils/sse'

export type PackageEventFrameHandler = (frame: SseFrame) => void

export type PackageEventsConnection = {
  close: () => void
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>
type HandleAuthenticationLike = typeof handleAuthentication
type SetTimeoutLike = (callback: () => void, delayMs: number) => number
type ClearTimeoutLike = (timeoutId: number) => void

export type ConnectPackageEventsOptions = {
  fetchImpl?: FetchLike
  handleAuthenticationImpl?: HandleAuthenticationLike
  setTimeoutImpl?: SetTimeoutLike
  clearTimeoutImpl?: ClearTimeoutLike
}

const INITIAL_RETRY_DELAY_MS = 1000
const MAX_RETRY_DELAY_MS = 30 * 1000
const RETRY_AFTER_HEADER = 'retry-after'

export function getPackageEventsUrl(packageId: Key): string {
  return `${API_V1}/packages/${encodeURIComponent(packageId)}/events`
}

/**
 * Opens a package events stream (SSE over fetch) and keeps it alive:
 * - 200: reads frames until the stream closes, then reconnects immediately
 * - 401: refreshes the auth token and reconnects when the refresh succeeds
 * - 301/403/404: stops
 * - 500/503/network errors: retries with exponential backoff, honoring Retry-After when present
 * There is no initial event and no replay after reconnect by design.
 */
export function connectPackageEvents(
  packageId: Key,
  onEvent: PackageEventFrameHandler,
  options: ConnectPackageEventsOptions = {},
): PackageEventsConnection {
  const fetchImpl = options.fetchImpl ?? fetch
  const handleAuthenticationImpl = options.handleAuthenticationImpl ?? handleAuthentication
  const setTimeoutImpl = options.setTimeoutImpl ?? ((callback, delayMs) => setTimeout(callback, delayMs) as unknown as number)
  const clearTimeoutImpl = options.clearTimeoutImpl ?? ((timeoutId) => clearTimeout(timeoutId as Parameters<typeof clearTimeout>[0]))

  let closed = false
  let generation = 0
  let retryAttempt = 0
  let retryTimeoutId: number | undefined
  let abortController: AbortController | null = null

  const clearScheduledRetry = (): void => {
    if (retryTimeoutId !== undefined) {
      clearTimeoutImpl(retryTimeoutId)
      retryTimeoutId = undefined
    }
  }

  const isStale = (myGeneration: number): boolean => closed || myGeneration !== generation

  const getRetryDelayMs = (retryAfterHeader: string | null): number => {
    if (retryAfterHeader !== null) {
      const seconds = Number.parseInt(retryAfterHeader, 10)
      if (Number.isFinite(seconds) && seconds >= 0) {
        return seconds * 1000
      }
    }
    return Math.min(INITIAL_RETRY_DELAY_MS * 2 ** retryAttempt, MAX_RETRY_DELAY_MS)
  }

  const scheduleReconnect = (delayMs: number): void => {
    const myGeneration = generation
    retryTimeoutId = setTimeoutImpl(() => {
      retryTimeoutId = undefined
      if (isStale(myGeneration)) {
        return
      }
      void connect()
    }, delayMs)
  }

  async function readStream(response: Response, myGeneration: number): Promise<void> {
    const reader = response.body?.getReader()
    if (!reader) {
      scheduleReconnect(getRetryDelayMs(null))
      retryAttempt++
      return
    }
    const decoder = new TextDecoder()
    let buffer = ''
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (isStale(myGeneration)) {
          return
        }
        if (done) {
          break
        }
        buffer += decoder.decode(value, { stream: true })
        const { frames, rest } = splitSseFrames(buffer)
        buffer = rest
        for (const frame of frames) {
          onEvent(frame)
        }
      }
    } catch {
      if (isStale(myGeneration)) {
        return
      }
      scheduleReconnect(getRetryDelayMs(null))
      retryAttempt++
      return
    }
    if (isStale(myGeneration)) {
      return
    }
    // Normal close: reconnect immediately, resetting the backoff.
    retryAttempt = 0
    void connect()
  }

  async function connect(): Promise<void> {
    if (closed) {
      return
    }
    const myGeneration = generation
    abortController = new AbortController()
    let response: Response
    try {
      response = await fetchImpl(getPackageEventsUrl(packageId), {
        signal: abortController.signal,
        credentials: 'include',
        headers: { Accept: 'text/event-stream' },
      })
    } catch {
      if (isStale(myGeneration)) {
        return
      }
      scheduleReconnect(getRetryDelayMs(null))
      retryAttempt++
      return
    }
    if (isStale(myGeneration)) {
      return
    }

    if (response.redirected) {
      // Browsers follow redirects before we can see the 301 status. A moved package redirects to the new package
      // path; following it here would spin a tight reconnect loop against a non-SSE body, so stop and let
      // navigation to the new package route open the stream for the new package ID.
      console.warn(`Package events stream for ${packageId} stopped: the package was moved (redirected to ${response.url})`)
      return
    }

    if (response.status === 200) {
      retryAttempt = 0
      void readStream(response, myGeneration)
      return
    }

    if (response.status === 401) {
      const tokenRefreshResult = await handleAuthenticationImpl(401)
      if (!isStale(myGeneration) && isTokenRefreshed(tokenRefreshResult)) {
        void connect()
      }
      return
    }

    if (response.status === 301 || response.status === 403 || response.status === 404) {
      // Terminal statuses: reconnecting cannot help (moved package or lost access).
      console.warn(`Package events stream for ${packageId} stopped with status ${response.status}`)
      return
    }

    scheduleReconnect(getRetryDelayMs(response.headers.get(RETRY_AFTER_HEADER)))
    retryAttempt++
  }

  void connect()

  return {
    close: () => {
      closed = true
      generation++
      clearScheduledRetry()
      abortController?.abort()
    },
  }
}
