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
type NowLike = () => number

export type ConnectPackageEventsOptions = {
  fetchImpl?: FetchLike
  handleAuthenticationImpl?: HandleAuthenticationLike
  setTimeoutImpl?: SetTimeoutLike
  clearTimeoutImpl?: ClearTimeoutLike
  nowImpl?: NowLike
}

const INITIAL_RETRY_DELAY_MS = 1000
const MAX_RETRY_DELAY_MS = 30 * 1000
const RETRY_AFTER_HEADER = 'retry-after'
// A stream that closes sooner lived shorter than any real SSE connection and is treated as a failure (with
// backoff) instead of an immediate reconnect, so a proxy page answering 200 and closing at once cannot spin
// a tight reconnect loop.
const MIN_STREAM_LIFETIME_MS = 5 * 1000

export function getPackageEventsUrl(packageId: Key): string {
  return `${API_V1}/packages/${encodeURIComponent(packageId)}/events`
}

/**
 * Opens a package events stream (SSE over fetch) and keeps it alive:
 * - 200: reads frames until the stream closes, then reconnects immediately (a stream that closes at once backs
 *   off instead, so a non-SSE 200 body cannot loop)
 * - 401: refreshes the auth token and reconnects when the refresh succeeds; a rejected refresh or repeated 401
 *   after a refresh backs off
 * - redirect (a moved package, visible as opaqueredirect with redirect: 'manual')/403/404: stops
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
  const nowImpl = options.nowImpl ?? Date.now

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

  async function readStream(response: Response, myGeneration: number, connectedAtMs: number): Promise<void> {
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
    // Normal close (for example the server-side 30-minute limit): reconnect immediately, resetting the
    // backoff. A stream that closed at once is a failure, not a normal close, and backs off instead.
    if (nowImpl() - connectedAtMs < MIN_STREAM_LIFETIME_MS) {
      scheduleReconnect(getRetryDelayMs(null))
      retryAttempt++
      return
    }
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
        // A moved package redirects the events path to the new package. Following it here would open a live
        // stream for the new package and leave it unread, so redirects are left to navigation instead.
        redirect: 'manual',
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

    if (response.type === 'opaqueredirect') {
      // With redirect: 'manual' a moved package surfaces as an opaque redirect: the second request is never
      // sent. Stop and let navigation to the new package route open the stream for the new package ID.
      console.warn(`Package events stream for ${packageId} stopped: the package was moved`)
      return
    }

    if (response.status === 200) {
      retryAttempt = 0
      void readStream(response, myGeneration, nowImpl())
      return
    }

    if (response.status === 401) {
      // A rejected refresh (for example the network is not up yet) must not kill the stream: back off and
      // retry. A refresh that succeeds but is answered with 401 again backs off too, so a revoked session
      // cannot spin a tight reconnect loop.
      let tokenRefreshResult: Awaited<ReturnType<HandleAuthenticationLike>> | undefined
      try {
        tokenRefreshResult = await handleAuthenticationImpl(401)
      } catch {
        if (!isStale(myGeneration)) {
          scheduleReconnect(getRetryDelayMs(null))
          retryAttempt++
        }
        return
      }
      if (isStale(myGeneration)) {
        return
      }
      if (isTokenRefreshed(tokenRefreshResult)) {
        if (retryAttempt === 0) {
          void connect()
        } else {
          scheduleReconnect(getRetryDelayMs(null))
        }
        retryAttempt++
      }
      return
    }

    // With redirect: 'manual' a redirect never surfaces as a status here, so 301 is not listed.
    if (response.status === 403 || response.status === 404) {
      // Terminal statuses: reconnecting cannot help (lost access).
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
