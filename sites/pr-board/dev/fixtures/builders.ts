// Small builders for raw GraphQL nodes, shared by the corner cases and the generated board.

import { DAY_MS, HOUR_MS, MINUTE_MS } from '../../src/board/format.ts'
import type {
  RawActor,
  RawCheckRun,
  RawLabel,
  RawPullRequest,
  RawReview,
  RawReviewRequest,
  RawRollup,
  RawStatusContext,
} from '../../src/github/raw.ts'
import { avatarUrl } from '../avatars.ts'
import { REPO_URL } from './people.ts'

type FixtureActor = RawActor & { avatarUrl: string }

export type FixtureAgo = (days: number, hours?: number, minutes?: number) => string

// A mock PR and the note the board shows under its title.
export interface FixtureEntry {
  node: RawPullRequest
  // Shown under the title on the board; null for ordinary PRs.
  note: string | null
}

export const PULLS_URL = `${REPO_URL}/pulls`
export const ISSUES_URL = `${REPO_URL}/issues`
const ACTIONS_URL = `${REPO_URL}/actions`

export function user(login: string): FixtureActor {
  return { __typename: 'User', login: login, avatarUrl: avatarUrl(login) }
}

export function bot(login: string): FixtureActor {
  return { __typename: 'Bot', login: login, avatarUrl: avatarUrl(login) }
}

export function conn<T>(nodes: (T | null)[]): { nodes: (T | null)[] } {
  return { nodes }
}

export function label(name: string, color: string, description = ''): RawLabel {
  return { name, color, description }
}

export function rollup(state: string | null, contexts?: RawRollup['contexts']): RawPullRequest['commits'] {
  const statusCheckRollup: RawRollup | null = state ? { state } : null
  if (statusCheckRollup && contexts) {
    statusCheckRollup.contexts = contexts
  }
  return conn([{ commit: { statusCheckRollup } }])
}

export function run(name: string, conclusion: string, workflow: string | null = 'CI'): RawCheckRun {
  return {
    __typename: 'CheckRun',
    name: name,
    conclusion: conclusion,
    detailsUrl: ACTIONS_URL,
    checkSuite: { workflowRun: workflow ? { workflow: { name: workflow } } : null },
  }
}

export function checks(
  list: (RawCheckRun | RawStatusContext)[],
  { totalCount = list.length, hasNextPage = false } = {},
): RawRollup['contexts'] {
  return { totalCount: totalCount, pageInfo: { hasNextPage }, nodes: list }
}

export function review(state: string, login: string | null, submittedAt: string): RawReview {
  return { state: state, submittedAt: submittedAt, author: login ? user(login) : null }
}

export function requested(login: string): RawReviewRequest {
  return { requestedReviewer: { ...user(login), __typename: 'User' } }
}

export function team(name: string): RawReviewRequest {
  return { requestedReviewer: { __typename: 'Team', name: name, avatarUrl: null } }
}

// Converts days, hours, and minutes before the mock clock to an ISO time.
export function agoFrom(now: number): FixtureAgo {
  return (days: number, hours = 0, minutes = 0) =>
    new Date(now - days * DAY_MS - hours * HOUR_MS - minutes * MINUTE_MS).toISOString()
}
