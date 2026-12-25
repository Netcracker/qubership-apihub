import { http, HttpResponse } from 'msw'

// Sends a sample publication event a few seconds after the stream opens, so the publication toast can be
// tried without a backend that has the events endpoint. The revision number is arbitrary but greater than 1,
// so the frame parses as a new-revision event.
const SAMPLE_NEW_REVISION_FRAME = 'event: new-revision\ndata: {"version":"1.0","revision":2,"status":"release"}\n\n'
const SAMPLE_EVENT_DELAY_MS = 3_000

export const packageEventsHandlers = [
  http.get('*/api/v1/packages/:packageKey/events', () => {
    const encoder = new TextEncoder()
    let heartbeat: ReturnType<typeof setInterval> | undefined
    let sampleEventTimeout: ReturnType<typeof setTimeout> | undefined
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        sampleEventTimeout = setTimeout(() => {
          controller.enqueue(encoder.encode(SAMPLE_NEW_REVISION_FRAME))
        }, SAMPLE_EVENT_DELAY_MS)
        heartbeat = setInterval(() => {
          controller.enqueue(encoder.encode(': ping\n\n'))
        }, 15_000)
      },
      cancel() {
        // The stream closes when the client aborts the connection (package switch/unmount).
        if (heartbeat !== undefined) {
          clearInterval(heartbeat)
        }
        if (sampleEventTimeout !== undefined) {
          clearTimeout(sampleEventTimeout)
        }
      },
    })

    return new HttpResponse(stream, {
      headers: { 'Content-Type': 'text/event-stream' },
    })
  }),
]
