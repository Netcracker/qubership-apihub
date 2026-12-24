// Corner cases. GitHub quirks: null entries inside connections, inline review comments, and lockfile exclusions.

import { conn, PULLS_URL, review, user } from '../builders.ts'
import type { FixtureEntry } from '../builders.ts'
import { caseKit } from './kit.ts'

const FIRST_NUMBER = 9800

export function quirkCases(now: number): FixtureEntry[] {
  const { node, ago } = caseKit(now, FIRST_NUMBER)
  return [
    node(
      'Null GraphQL entries are skipped; an inline review comment shows its file; pnpm-lock.yaml is excluded from PR size.',
      {
        title: 'fix(portal-backend): preserve the requested revision when comparing',
        author: user('anna-dev'),
        createdAt: ago(0, 4),
        updatedAt: ago(0, 1),
        additions: 1802,
        deletions: 1702,
        files: {
          pageInfo: { hasNextPage: false },
          nodes: [
            null,
            { path: 'package.json', additions: 2, deletions: 2 },
            { path: 'pnpm-lock.yaml', additions: 1800, deletions: 1700 },
          ],
        },
        assignees: conn([null, { login: 'anna-dev', avatarUrl: user('anna-dev').avatarUrl }]),
        closingIssuesReferences: conn([null]),
        projectsV2: conn([null, { title: 'Widgets sprint' }]),
        commits: conn([null]),
        latestOpinionatedReviews: conn([review('APPROVED', 'chen-li', ago(0, 1))]),
        reviews: conn([
          {
            state: 'COMMENTED',
            submittedAt: ago(0, 1),
            author: user('chen-li'),
            body: '',
            comments: conn([{
              createdAt: ago(0, 1, 5),
              publishedAt: ago(0, 1),
              author: user('chen-li'),
              url: `${PULLS_URL}#discussion_r1`,
              path: 'frontend/api-diff/src/schema.ts',
              body: 'Consider returning early when `items` is an empty tuple.',
            }]),
          },
        ]),
      },
    ),
  ]
}
