import { http, HttpResponse } from 'msw'

export const packageEventsHandlers = [
  http.get('*/api/v1/packages/:packageKey/events', () => {
    const encoder = new TextEncoder()
    let heartbeat: ReturnType<typeof setInterval> | undefined
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        heartbeat = setInterval(() => {
          controller.enqueue(encoder.encode(': ping\n\n'))
        }, 15_000)
      },
      cancel() {
        // The stream closes when the client aborts the connection (package switch/unmount).
        if (heartbeat !== undefined) {
          clearInterval(heartbeat)
        }
      },
    })

    return new HttpResponse(stream, {
      headers: { 'Content-Type': 'text/event-stream' },
    })
  }),
]
