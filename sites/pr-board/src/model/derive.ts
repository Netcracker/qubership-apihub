// Adds the fields the board computes for each PR: age, areas, attention, bot authorship, and the search text.

import { DAY_MS } from '../board/format.ts'
import { sameName } from '../names.ts'
import { GHOST_LOGIN } from '../types.ts'
import type { AreaId, DerivedPullRequest, PullRequest, Sprint } from '../types.ts'
import { areasOf } from './areas.ts'
import { cleanCommentText } from './comments.ts'
import { attentionReasons, DEFAULT_RULES, isBot } from './rules.ts'
import type { Rules } from './rules.ts'
import { derivePrSize } from './size.ts'
import type { PrSizeInfo } from './size.ts'

export function daysBetween(fromIso: string, now: number): number {
  return Math.max(0, Math.floor((now - Date.parse(fromIso)) / DAY_MS))
}

const pad = (part: number): string => String(part).padStart(2, '0')

// The viewer's local calendar day as YYYY-MM-DD.
function localDay(time: number): string {
  const date = new Date(time)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

// Calendar arithmetic on a YYYY-MM-DD date, in UTC so daylight saving never shifts it.
function addDays(day: string, days: number): string {
  const [year, month, date] = day.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, date + days)).toISOString().slice(0, 10)
}

// The first and last day of a sprint as YYYY-MM-DD.
export function sprintDays(sprint: Sprint): { first: string; last: string } {
  return { first: sprint.startDate, last: addDays(sprint.startDate, sprint.duration - 1) }
}

// Iteration dates have no time zone, so use the viewer's local day for both boundaries.
export function isCurrentSprint(sprint: Sprint | null, now: number): boolean {
  if (!sprint) {
    return false
  }
  const today = localDay(now)
  const { first, last } = sprintDays(sprint)
  return today >= first && today <= last
}

// On a PR the viewer did not open, a personal review request is new, or again after an earlier review.
export function myReview(pr: PullRequest, viewer: string): DerivedPullRequest['myReview'] {
  if (!viewer || (pr.author && sameName(pr.author.login, viewer))) {
    return null
  }
  if (!pr.requestedReviewers.some((r) => !r.team && sameName(r.login, viewer))) {
    return null
  }
  return pr.reviewers.some((r) => sameName(r.login, viewer)) ? 'again' : 'requested'
}

export function isReadyForMerge(pr: Pick<PullRequest, 'draft' | 'ci' | 'review' | 'mergeable'>): boolean {
  return !pr.draft && pr.review === 'approved' && pr.ci === 'passing' && pr.mergeable === 'clean'
}

export function derive(pr: PullRequest, now: number, rules: Rules = DEFAULT_RULES, viewer = ''): DerivedPullRequest {
  const ageDays = daysBetween(pr.createdAt, now)
  const latestComment = pr.comments[0] || null
  const commentText = latestComment ? cleanCommentText(latestComment.body) : ''
  const authorKey = pr.author ? pr.author.login : GHOST_LOGIN
  const attention = attentionReasons(pr, ageDays, rules)
  const areas = areasOf(pr, rules.areaCriteria)
  const readyForMerge = isReadyForMerge(pr)
  const size = derivePrSize(pr, ageDays)
  return {
    ...pr,
    latestComment: latestComment,
    areas: areas,
    authorKey: authorKey,
    bot: isBot(pr.author, rules.extraBots),
    ageDays: ageDays,
    stale: ageDays > rules.staleDays,
    readyForMerge: readyForMerge,
    size: size,
    inCurrentSprint: pr.issues.some((issue) => isCurrentSprint(issue.sprint, now)),
    myReview: myReview(pr, viewer),
    attention: attention,
    commentText: commentText,
    searchText: buildSearchText(pr, authorKey, areas, attention, readyForMerge, size),
  }
}

function buildSearchText(
  pr: PullRequest,
  authorKey: string,
  areas: AreaId[],
  attention: string[],
  readyForMerge: boolean,
  size: PrSizeInfo,
): string {
  return [
    `#${pr.number}`,
    pr.repo,
    pr.title,
    authorKey,
    pr.base,
    pr.ci,
    pr.review.replace('_', ' '),
    pr.mergeable === 'conflicts' ? 'conflicts' : '',
    pr.draft ? 'draft' : '',
    readyForMerge ? 'ready for merge' : '',
    size.size,
    size.unit.name,
    areas.join(' '),
    pr.assignees.map((assignee) => assignee.login).join(' '),
    pr.reviewers.map((reviewer) => reviewer.login).join(' '),
    pr.requestedReviewers.map((reviewer) => reviewer.login).join(' '),
    pr.labels.map((label) => label.name).join(' '),
    pr.checks ? pr.checks.failed.map((check) => `${check.name} ${check.workflow || ''}`).join(' ') : '',
    pr.issues.map((issue) =>
      [
        issue.number ? `#${issue.number}` : '',
        issue.title,
        issue.type ? issue.type.name : '',
        ...(issue.labels || []).map((label) => label.name),
        issue.priority ? issue.priority.name : '',
        issue.sprint ? issue.sprint.title : '',
      ].join(' ')
    ).join(' '),
    (pr.projects || []).join(' '),
    pr.comments.map((comment) =>
      `${comment.author ? comment.author.login : ''} ${comment.path || ''} ${cleanCommentText(comment.body)}`
    )
      .join(' '),
    attention.join(' '),
  ].join(' ').toLowerCase()
}
