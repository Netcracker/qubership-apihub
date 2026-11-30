// Small HTTP helpers for the dev server's mock routes.

import type { IncomingMessage, ServerResponse } from 'node:http'
import type { MockResponse } from './scenarios/types.ts'

export const JSON_TYPE = 'application/json; charset=utf-8'
const TEXT_TYPE = 'text/plain; charset=utf-8'

export function send(res: ServerResponse, status: number, body: string, type = TEXT_TYPE): void {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' })
  res.end(body)
}

export function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = ''
    req.on('data', (chunk) => {
      body += chunk
    })
    req.on('end', () => resolve(body))
    req.on('error', reject)
  })
}

export async function respondMock(res: ServerResponse, response: MockResponse): Promise<void> {
  if (response.delayMs) {
    await delay(response.delayMs)
  }
  if (response.destroy) {
    res.socket?.destroy()
    return
  }
  // GitHub answers errors in JSON too, such as 401 Bad credentials; plain text stays plain text.
  send(res, response.status, response.body, /^\s*[[{]/.test(response.body) ? JSON_TYPE : TEXT_TYPE)
}

function delay(milliseconds: number): Promise<unknown> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}
