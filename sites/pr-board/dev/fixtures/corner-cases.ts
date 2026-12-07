// Corner cases as raw GraphQL pull request nodes, sorted by topic under cases/. The dev server runs them through the
// same normalizePullRequest() as real data, so they exercise parsing as well as layout.

import type { FixtureEntry } from './builders.ts'
import { attentionCases } from './cases/attention.ts'
import { authorCases } from './cases/authors.ts'
import { checkCases } from './cases/checks.ts'
import { commentCases } from './cases/comments.ts'
import { discussionCases } from './cases/discussions.ts'
import { labelCases } from './cases/labels.ts'
import { quirkCases } from './cases/quirks.ts'
import { reviewerCases } from './cases/reviewers.ts'
import { reviewCases } from './cases/reviews.ts'
import { titleCases } from './cases/titles.ts'

export function cornerCaseNodes(now: number): FixtureEntry[] {
  return [
    ...titleCases(now),
    ...authorCases(now),
    ...checkCases(now),
    ...reviewCases(now),
    ...reviewerCases(now),
    ...commentCases(now),
    ...discussionCases(now),
    ...labelCases(now),
    ...attentionCases(now),
    ...quirkCases(now),
  ]
}
