import type { RestUser } from '../../src/github/raw.ts'
// The REST answers behind the comments panel.

import { nodes } from '../../src/github/normalize.ts'
import type { RawActor, RestComment, RestReview } from '../../src/github/raw.ts'
import type { FixtureEntry } from '../fixtures/builders.ts'
import { gadgetsEntries } from '../fixtures/gadgets.ts'
import { DEV_REPOSITORY, GADGETS_REPOSITORY } from '../fixtures/people.ts'
import { MANY_FIRST_NUMBER, manyEntries, mixedEntries } from './entries.ts'

// REST names a GitHub App with its [bot] suffix, where GraphQL leaves it out, as on GitHub.
function restUser(actor: RawActor | null | undefined): RestUser | null {
  if (!actor) {
    return null
  }
  const bot = actor.__typename === 'Bot'
  return {
    login: bot ? `${actor.login}[bot]` : actor.login,
    'avatar_url': actor.avatarUrl || null,
    type: bot ? 'Bot' : 'User',
  }
}

// The REST answers behind the comments panel: every comment and review of a mock PR, or null when it does not exist.
export function restComments(
  repo: string,
  number: number,
  now: number,
): { comments: RestComment[]; reviews: RestReview[] } | null {
  const entries = entriesForRepository(repo, number, now)
  const entry = entries.find(({ node }) => node.number === number)
  if (!entry) {
    return null
  }
  return {
    comments: nodes(entry.node.comments).map((comment) => ({
      'created_at': comment.createdAt,
      body: comment.body,
      'html_url': comment.url || entry.node.url,
      user: restUser(comment.author),
    })),
    reviews: nodes(entry.node.reviews).map((review) => ({
      'submitted_at': review.submittedAt,
      body: review.body,
      'html_url': review.url || entry.node.url,
      user: restUser(review.author),
    })),
  }
}

function entriesForRepository(repo: string, number: number, now: number): FixtureEntry[] {
  switch (repo.toLowerCase()) {
    // The copies of the 300-PR scenario keep the comments of the PR they copy.
    case DEV_REPOSITORY:
      return number >= MANY_FIRST_NUMBER ? manyEntries(now) : mixedEntries(now)
    case GADGETS_REPOSITORY:
      return gadgetsEntries(now)
    default:
      return []
  }
}
