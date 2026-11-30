import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DAY_MS } from '../../src/board/format.ts'
import { derive } from '../../src/model/derive.ts'
import type { DerivedPullRequest, RequestedReviewer, Reviewer } from '../../src/types.ts'
import { NOW, pr } from '../helpers.ts'

test('derive computes age, ghost authors, and search text', () => {
  const result = derive(pr({ author: null, createdAt: new Date(NOW - 3 * DAY_MS - 1000).toISOString() }), NOW)
  assert.equal(result.ageDays, 3)
  assert.equal(result.authorKey, 'ghost')
  assert.ok(result.searchText.includes('#1'))
})

test('a PR waits for the viewer when they are requested in person, and is re-requested when they reviewed before', () => {
  const base = { author: { login: 'anna-dev', avatarUrl: null, bot: false }, reviewers: [], requestedReviewers: [] }
  const person = (login: string): RequestedReviewer => ({
    login: login,
    avatarUrl: null,
    bot: false,
    team: false,
  })
  const review = (
    login: string,
    state: string,
  ): Reviewer => ({
    login: login,
    avatarUrl: null,
    bot: false,
    state: state,
    at: null,
  })
  const mine = (fields: Record<string, unknown>, viewer = 'boris-k'): DerivedPullRequest['myReview'] =>
    derive(pr(fields), NOW, undefined, viewer).myReview
  assert.equal(mine({ ...base, requestedReviewers: [person('Boris-K')] }), 'requested', 'logins compare without case')
  assert.equal(
    mine({ ...base, requestedReviewers: [person('boris-k')], reviewers: [review('boris-k', 'CHANGES_REQUESTED')] }),
    'again',
  )
  assert.equal(
    mine({ ...base, requestedReviewers: [person('boris-k')], reviewers: [review('boris-k', 'DISMISSED')] }),
    'again',
  )
  assert.equal(mine({ ...base, reviewers: [review('boris-k', 'APPROVED')] }), null, 'reviewed and not asked again')
  assert.equal(
    mine({ ...base, requestedReviewers: [{ ...person('boris-k'), team: true }] }),
    null,
    'a team of that name is not the viewer',
  )
  assert.equal(
    mine({
      ...base,
      author: { login: 'boris-k', avatarUrl: null, bot: false },
      requestedReviewers: [person('boris-k')],
    }),
    null,
    'own PR',
  )
  assert.equal(mine({ ...base, requestedReviewers: [person('boris-k')] }, ''), null, 'no viewer')
})
