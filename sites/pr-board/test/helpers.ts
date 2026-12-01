import { DAY_MS } from '../src/board/format.ts'
import type { PullRequest } from '../src/types.ts'

export const NOW = Date.parse('2026-10-28T12:00:00Z')

// Installs Map-backed localStorage, optionally with removal or blocked access.
export function useStorage(blocked = false, removable = false): Map<string, string> {
  const entries = new Map<string, string>()
  const fail = (): never => {
    throw new Error('storage is blocked')
  }
  Object.assign(globalThis, {
    localStorage: {
      getItem: blocked ? fail : (key: string): string | null => entries.get(key) ?? null,
      setItem: blocked ? fail : (key: string, value: string): void => {
        entries.set(key, value)
      },
      ...(removable
        ? {
          removeItem: blocked ? fail : (key: string): void => {
            entries.delete(key)
          },
        }
        : {}),
    },
  })
  return entries
}

// Fixtures fill only the fields a rule reads, so they are cast rather than built in full.
export function pr(fields: Record<string, unknown> = {}): PullRequest {
  return {
    number: 1,
    title: 'feat: t',
    base: 'main',
    ci: 'passing',
    review: 'none',
    mergeable: 'clean',
    draft: false,
    author: { login: 'a', bot: false },
    assignees: [],
    createdAt: new Date(NOW - DAY_MS).toISOString(),
    additions: 12,
    deletions: 4,
    totalAdditions: 12,
    totalDeletions: 4,
    issues: [{ title: 'i' }],
    projects: [],
    labels: [],
    reviewers: [],
    requestedReviewers: [],
    comments: [],
    ...fields,
  } as unknown as PullRequest
}
