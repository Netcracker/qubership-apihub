import type { SseFrame } from '../utils/sse'
import { connectPackageEvents } from './packageEvents'

const encoder = new TextEncoder()

const flush = async (): Promise<void> => {
  await new Promise(resolve => setImmediate(resolve))
  await new Promise(resolve => setImmediate(resolve))
}

function streamResponse(chunks: string[], init: ResponseInit = {}): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk))
      }
      controller.close()
    },
  })
  return new Response(stream, { status: 200, ...init })
}

function controllableStream(): {
  response: Response
  push: (chunk: string) => void
  closeStream: () => void
} {
  let controller!: ReadableStreamDefaultController<Uint8Array>
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c
    },
  })
  return {
    response: new Response(stream, { status: 200 }),
    push: chunk => controller.enqueue(encoder.encode(chunk)),
    closeStream: () => controller.close(),
  }
}

type ScheduledRetry = { cb: () => void; delay: number }

function createManualTimer(): {
  scheduled: ScheduledRetry[]
  setTimeoutImpl: (cb: () => void, delay: number) => number
  clearTimeoutImpl: (id: number) => void
  runNextRetry: () => void
} {
  const scheduled: ScheduledRetry[] = []
  return {
    scheduled: scheduled,
    setTimeoutImpl: (cb: () => void, delay: number): number => {
      scheduled.push({ cb, delay })
      return scheduled.length
    },
    clearTimeoutImpl: (id: number): void => {
      scheduled[id - 1] = undefined as never
    },
    runNextRetry: (): void => {
      const item = scheduled.shift()
      item?.cb()
    },
  }
}

const NEW_VERSION_FRAME = 'event: new-version\ndata: {"version":"1.0","revision":1,"status":"draft"}\n\n'
const NEW_REVISION_FRAME = 'event: new-revision\ndata: {"version":"1.0","revision":2,"status":"release"}\n\n'

describe('connectPackageEvents', () => {
  it('passes parsed frames to onEvent and backs off when the stream closes at once', async () => {
    const frames: SseFrame[] = []
    const timer = createManualTimer()
    const fetchImpl = jest.fn()
      .mockImplementationOnce(() => Promise.resolve(streamResponse([NEW_VERSION_FRAME])))
      .mockImplementationOnce(() => Promise.resolve(streamResponse([NEW_REVISION_FRAME])))
      .mockImplementation(() => new Promise<Response>(() => { /* hang to stop the loop */ }))

    const connection = connectPackageEvents('pkg-1', frame => frames.push(frame), {
      fetchImpl: fetchImpl,
      setTimeoutImpl: timer.setTimeoutImpl,
      clearTimeoutImpl: timer.clearTimeoutImpl,
    })

    await flush()

    expect(fetchImpl).toHaveBeenNthCalledWith(1, '/api/v1/packages/pkg-1/events', expect.objectContaining({
      credentials: 'include',
      signal: expect.any(AbortSignal),
    }))
    expect(frames).toEqual([
      { event: 'new-version', data: '{"version":"1.0","revision":1,"status":"draft"}' },
    ])
    // The stream closed at once, so the reconnect backs off instead of looping tightly.
    expect(timer.scheduled).toHaveLength(1)
    expect(timer.scheduled[0]?.delay).toBe(1000)

    timer.runNextRetry()
    await flush()

    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(frames).toEqual([
      { event: 'new-version', data: '{"version":"1.0","revision":1,"status":"draft"}' },
      { event: 'new-revision', data: '{"version":"1.0","revision":2,"status":"release"}' },
    ])
    connection.close()
  })

  it('reconnects immediately after a long-lived stream closes', async () => {
    const frames: SseFrame[] = []
    let now = 0
    const nowImpl = (): number => {
      now += 60 * 1000
      return now
    }
    const fetchImpl = jest.fn()
      .mockImplementationOnce(() => Promise.resolve(streamResponse([NEW_VERSION_FRAME])))
      .mockImplementation(() => new Promise<Response>(() => { /* hang to stop the loop */ }))

    const connection = connectPackageEvents('pkg-1', frame => frames.push(frame), { fetchImpl, nowImpl })

    await flush()
    await flush()

    expect(fetchImpl.mock.calls.length).toBeGreaterThanOrEqual(2)
    expect(frames).toEqual([
      { event: 'new-version', data: '{"version":"1.0","revision":1,"status":"draft"}' },
    ])
    connection.close()
  })

  it('ignores heartbeat frames without data', async () => {
    const frames: SseFrame[] = []
    const { response, push, closeStream } = controllableStream()
    const fetchImpl = jest.fn().mockImplementation(() => Promise.resolve(response))

    const connection = connectPackageEvents('pkg-1', frame => frames.push(frame), { fetchImpl })
    await flush()

    push(': ping\n\n')
    await flush()

    expect(frames).toEqual([])
    expect(fetchImpl).toHaveBeenCalledTimes(1)

    connection.close()
    closeStream()
  })

  it('stops delivering events after close', async () => {
    const frames: SseFrame[] = []
    const { response, push, closeStream } = controllableStream()
    const fetchImpl = jest.fn().mockImplementation(() => Promise.resolve(response))

    const connection = connectPackageEvents('pkg-1', frame => frames.push(frame), { fetchImpl })
    await flush()

    push(NEW_VERSION_FRAME)
    await flush()
    expect(frames).toHaveLength(1)

    connection.close()
    push(NEW_REVISION_FRAME)
    closeStream()
    await flush()

    expect(frames).toHaveLength(1)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('reconnects after 401 when the token is refreshed', async () => {
    const fetchImpl = jest.fn()
      .mockImplementationOnce(() => Promise.resolve(streamResponse([], { status: 401 })))
      .mockImplementation(() => new Promise<Response>(() => { /* noop */ }))
    const handleAuthenticationImpl = jest.fn().mockResolvedValue('token-refreshed')

    const connection = connectPackageEvents('pkg-1', () => { /* noop */ }, { fetchImpl, handleAuthenticationImpl })
    await flush()
    await flush()

    expect(handleAuthenticationImpl).toHaveBeenCalledWith(401)
    expect(fetchImpl).toHaveBeenCalledTimes(2)

    connection.close()
  })

  it('stops after 401 when the token cannot be refreshed', async () => {
    const fetchImpl = jest.fn().mockImplementation(() => Promise.resolve(streamResponse([], { status: 401 })))
    const handleAuthenticationImpl = jest.fn().mockResolvedValue('unknown')

    const connection = connectPackageEvents('pkg-1', () => { /* noop */ }, { fetchImpl, handleAuthenticationImpl })
    await flush()
    await flush()

    expect(fetchImpl).toHaveBeenCalledTimes(1)

    connection.close()
  })

  it('backs off and retries when the token refresh rejects', async () => {
    const timer = createManualTimer()
    const fetchImpl = jest.fn().mockImplementation(() => Promise.resolve(streamResponse([], { status: 401 })))
    const handleAuthenticationImpl = jest.fn().mockRejectedValue(new Error('network is not up yet'))

    const connection = connectPackageEvents('pkg-1', () => { /* noop */ }, {
      fetchImpl: fetchImpl,
      handleAuthenticationImpl: handleAuthenticationImpl,
      setTimeoutImpl: timer.setTimeoutImpl,
      clearTimeoutImpl: timer.clearTimeoutImpl,
    })
    await flush()

    expect(timer.scheduled).toHaveLength(1)
    expect(timer.scheduled[0]?.delay).toBe(1000)

    timer.runNextRetry()
    for (let i = 0; i < 5 && handleAuthenticationImpl.mock.calls.length < 2; i++) {
      await flush()
    }

    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(handleAuthenticationImpl).toHaveBeenCalledTimes(2)

    connection.close()
  })

  it('backs off when the stream keeps answering 401 after a refresh', async () => {
    const timer = createManualTimer()
    const fetchImpl = jest.fn().mockImplementation(() => Promise.resolve(streamResponse([], { status: 401 })))
    const handleAuthenticationImpl = jest.fn().mockResolvedValue('token-refreshed')

    const connection = connectPackageEvents('pkg-1', () => { /* noop */ }, {
      fetchImpl: fetchImpl,
      handleAuthenticationImpl: handleAuthenticationImpl,
      setTimeoutImpl: timer.setTimeoutImpl,
      clearTimeoutImpl: timer.clearTimeoutImpl,
    })
    await flush()
    await flush()

    // The first retry after a refresh is immediate; the repeated 401 backs off instead of looping tightly
    // (the second attempt is the first backed-off one, so the delay is doubled once).
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(handleAuthenticationImpl).toHaveBeenCalledTimes(2)
    expect(timer.scheduled).toHaveLength(1)
    expect(timer.scheduled[0]?.delay).toBe(2000)

    connection.close()
  })

  it.each([301, 403, 404])('stops after terminal status %i without retry', async (status) => {
    const timer = createManualTimer()
    const fetchImpl = jest.fn().mockImplementation(() => Promise.resolve(streamResponse([], { status })))

    const connection = connectPackageEvents('pkg-1', () => { /* noop */ }, {
      fetchImpl: fetchImpl,
      setTimeoutImpl: timer.setTimeoutImpl,
      clearTimeoutImpl: timer.clearTimeoutImpl,
    })
    await flush()
    await flush()

    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(timer.scheduled).toHaveLength(0)

    connection.close()
  })

  it('stops after a followed redirect without retry', async () => {
    // Browsers follow a 301 before response.status is visible, so a moved package surfaces as
    // response.redirected instead of status 301; following the redirect would loop on a non-SSE body.
    const timer = createManualTimer()
    const redirectedResponse = streamResponse([], { status: 200 })
    Object.defineProperty(redirectedResponse, 'redirected', { value: true })
    Object.defineProperty(redirectedResponse, 'url', { value: 'http://localhost/portal/packages/pkg-2' })
    const fetchImpl = jest.fn().mockImplementation(() => Promise.resolve(redirectedResponse))

    const connection = connectPackageEvents('pkg-1', () => { /* noop */ }, {
      fetchImpl: fetchImpl,
      setTimeoutImpl: timer.setTimeoutImpl,
      clearTimeoutImpl: timer.clearTimeoutImpl,
    })
    await flush()
    await flush()

    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(timer.scheduled).toHaveLength(0)

    connection.close()
  })

  it('retries after 500 with exponential backoff', async () => {
    const timer = createManualTimer()
    const fetchImpl = jest.fn()
      .mockImplementationOnce(() => Promise.resolve(streamResponse([], { status: 500 })))
      .mockImplementation(() => new Promise<Response>(() => { /* noop */ }))
    const handleAuthenticationImpl = jest.fn().mockResolvedValue(undefined)

    const connection = connectPackageEvents('pkg-1', () => { /* noop */ }, {
      fetchImpl: fetchImpl,
      handleAuthenticationImpl: handleAuthenticationImpl,
      setTimeoutImpl: timer.setTimeoutImpl,
      clearTimeoutImpl: timer.clearTimeoutImpl,
    })
    await flush()

    expect(timer.scheduled).toHaveLength(1)
    expect(timer.scheduled[0]?.delay).toBe(1000)

    timer.runNextRetry()
    await flush()
    expect(fetchImpl).toHaveBeenCalledTimes(2)

    connection.close()
  })

  it('honors Retry-After header on 503', async () => {
    const timer = createManualTimer()
    const fetchImpl = jest.fn().mockImplementation(() => Promise.resolve(streamResponse([], {
      status: 503,
      headers: { 'retry-after': '2' },
    })))

    const connection = connectPackageEvents('pkg-1', () => { /* noop */ }, {
      fetchImpl: fetchImpl,
      setTimeoutImpl: timer.setTimeoutImpl,
      clearTimeoutImpl: timer.clearTimeoutImpl,
    })
    await flush()

    expect(timer.scheduled).toHaveLength(1)
    expect(timer.scheduled[0]?.delay).toBe(2000)

    connection.close()
  })

  it('retries after a network error', async () => {
    const timer = createManualTimer()
    const fetchImpl = jest.fn()
      .mockImplementationOnce(() => Promise.reject(new Error('network down')))
      .mockImplementation(() => new Promise<Response>(() => { /* noop */ }))

    const connection = connectPackageEvents('pkg-1', () => { /* noop */ }, {
      fetchImpl: fetchImpl,
      setTimeoutImpl: timer.setTimeoutImpl,
      clearTimeoutImpl: timer.clearTimeoutImpl,
    })
    await flush()

    expect(timer.scheduled).toHaveLength(1)
    timer.runNextRetry()
    await flush()
    expect(fetchImpl).toHaveBeenCalledTimes(2)

    connection.close()
  })

  it('does not reconnect after close even if a retry was scheduled', async () => {
    const timer = createManualTimer()
    const fetchImpl = jest.fn().mockImplementation(() => Promise.resolve(streamResponse([], { status: 500 })))

    const connection = connectPackageEvents('pkg-1', () => { /* noop */ }, {
      fetchImpl: fetchImpl,
      setTimeoutImpl: timer.setTimeoutImpl,
      clearTimeoutImpl: timer.clearTimeoutImpl,
    })
    await flush()

    expect(timer.scheduled).toHaveLength(1)
    connection.close()
    timer.runNextRetry()
    await flush()

    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('URL-encodes package id in the events endpoint', async () => {
    const fetchImpl = jest.fn().mockImplementation(() => new Promise<Response>(() => { /* noop */ }))

    const connection = connectPackageEvents('group/pkg 1', () => { /* noop */ }, { fetchImpl })
    await flush()

    expect(fetchImpl).toHaveBeenCalledWith('/api/v1/packages/group%2Fpkg%201/events', expect.anything())

    connection.close()
  })
})
