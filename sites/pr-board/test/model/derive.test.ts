import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DAY_MS } from '../../src/board/format.ts'
import { readyForMergeState } from '../../src/board/states.ts'
import { derive, isReadyForMerge } from '../../src/model/derive.ts'
import type { DerivedPullRequest, RequestedReviewer, Reviewer } from '../../src/types.ts'
import { NOW, pr } from '../helpers.ts'

test('derive computes age, ghost authors, readyForMerge, PR size, and search text', () => {
  const result = derive(pr({ author: null, createdAt: new Date(NOW - 3 * DAY_MS - 1000).toISOString() }), NOW)
  assert.equal(result.ageDays, 3)
  assert.equal(result.authorKey, 'ghost')
  assert.equal(result.readyForMerge, false)
  assert.equal(result.size.size, 'XS')
  assert.ok(result.searchText.includes('#1'))
})

test('readyForMerge requires approval without changes requested, passing CI, clean mergeability, and non-draft', () => {
  const ready = derive(pr({ review: 'approved', ci: 'passing', mergeable: 'clean', draft: false }), NOW)
  assert.equal(ready.readyForMerge, true)
  assert.equal(readyForMergeState(ready).short, 'Yes')
  assert.equal(readyForMergeState(ready).tone, 'good')
  assert.ok(ready.searchText.includes('ready for merge'))

  for (
    const [override, blocker] of [
      [{ draft: true }, 'draft'],
      [{ review: 'none' }, 'no approval'],
      [{ review: 'changes_requested' }, 'changes requested'],
      [{ ci: 'failing' }, 'CI failing'],
      [{ ci: 'running' }, 'CI running'],
      [{ ci: 'none' }, 'CI no checks'],
      [{ mergeable: 'conflicts' }, 'merge conflicts'],
      [{ mergeable: 'unknown' }, 'mergeability pending'],
    ] as const
  ) {
    const blocked = derive(pr({ review: 'approved', ci: 'passing', mergeable: 'clean', draft: false, ...override }), NOW)
    assert.equal(isReadyForMerge(blocked), false, blocker)
    assert.equal(blocked.readyForMerge, false, blocker)
    assert.match(readyForMergeState(blocked).hint || '', new RegExp(blocker))
  }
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
