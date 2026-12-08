// Turns raw GraphQL nodes into the board's PullRequest shape.

import { stripHtmlComments } from '../model/comments.ts'
import { parseNamedColor, parseSprint } from '../model/fields.ts'
import { computeLineCounts } from '../model/size.ts'
import { GHOST_LOGIN } from '../types.ts'
import type {
  Actor,
  Checks,
  CiState,
  Comment,
  FailedCheck,
  Issue,
  Label,
  MergeState,
  PullRequest,
  RequestedReviewer,
  ReviewState,
} from '../types.ts'
import type {
  Connection,
  RawActor,
  RawChangedFile,
  RawComment,
  RawIssue,
  RawLabel,
  RawProjectItem,
  RawPullRequest,
  RawReview,
  RawReviewComment,
  RawReviewRequest,
  RawRollup,
} from './raw.ts'

const RECENT_COMMENTS = 2

// Long bot reports are cut for the board preview; the popover links to the full comment.
export const COMMENT_BODY_LIMIT = 4000

const CI_BY_ROLLUP: Record<string, CiState> = {
  SUCCESS: 'passing',
  FAILURE: 'failing',
  ERROR: 'failing',
  PENDING: 'running',
  EXPECTED: 'running',
}

const HEX_COLOR = /^[0-9a-f]{6}$/i

// CANCELLED is left out on purpose: superseded runs are cancelled and do not fail the PR.
const FAILED_CHECK_CONCLUSIONS = new Set(['FAILURE', 'TIMED_OUT', 'STARTUP_FAILURE', 'ACTION_REQUIRED'])
const FAILED_STATUS_STATES = new Set(['FAILURE', 'ERROR'])

const MERGEABLE_BY_STATE: Record<string, MergeState> = {
  MERGEABLE: 'clean',
  CONFLICTING: 'conflicts',
  UNKNOWN: 'unknown',
}

export function nodes<T>(connection: Connection<T>): T[] {
  return ((connection && connection.nodes) || []).filter((node): node is T => node !== null)
}

function person(actor: RawActor | null | undefined): Actor | null {
  if (!actor) {
    return null
  }
  return { login: actor.login, avatarUrl: actor.avatarUrl || null, bot: actor.__typename === 'Bot' }
}

// latestOpinionatedReviews already drops comment-only reviews, so a later comment never cancels an approval.
export function reviewState(reviews: RawReview[]): ReviewState {
  if (reviews.some((review) => review.state === 'CHANGES_REQUESTED')) {
    return 'changes_requested'
  }
  return reviews.some((review) => review.state === 'APPROVED') ? 'approved' : 'none'
}

// The cut never splits a character made of two UTF-16 units, and never leaves an HTML comment open, which would hide
// the rest of the rendered body.
function clip(body: string): { body: string; truncated: boolean } {
  if (body.length <= COMMENT_BODY_LIMIT) {
    return { body: body, truncated: false }
  }
  let end = COMMENT_BODY_LIMIT
  const code = body.charCodeAt(end)
  if (code >= 0xdc00 && code <= 0xdfff) {
    end -= 1
  }
  let cut = body.slice(0, end)
  const open = cut.lastIndexOf('<!--')
  if (open >= 0 && cut.indexOf('-->', open) < 0) {
    cut = cut.slice(0, open)
  }
  return { body: `${cut.trimEnd()}…`, truncated: true }
}

// Check links come from third-party integrations, so only https ones reach a link on the page.
function httpsUrl(url: string | null | undefined): string | null {
  return url && /^https:\/\//i.test(url) ? url : null
}

// Newest first: issue comments, review summaries, and submitted inline review comments together, skipping bodies that
// are empty or only HTML comments.
export function mergeComments(
  comments: RawComment[],
  reviews: RawReview[],
  reviewComments: RawReviewComment[] = [],
): Omit<Comment, 'truncated'>[] {
  const inlineFromReviews = reviews.flatMap((review) => {
    if (review.state === 'PENDING' || ('submittedAt' in review && !review.submittedAt)) {
      return []
    }
    return nodes(review.comments).map((comment) => ({
      at: comment.publishedAt || comment.createdAt || review.submittedAt || '',
      body: comment.body,
      url: comment.url || review.url || null,
      author: person(comment.author || review.author),
      ...(comment.path ? { path: comment.path } : {}),
    }))
  })
  const standaloneInline = reviewComments.map((comment) => ({
    at: comment.publishedAt || comment.createdAt || '',
    body: comment.body,
    url: comment.url || null,
    author: person(comment.author),
    ...(comment.path ? { path: comment.path } : {}),
  }))
  const candidates = [
    ...comments.map((comment) => ({
      at: comment.createdAt,
      body: comment.body,
      url: comment.url || null,
      author: person(comment.author),
    })),
    ...reviews.map((review) => ({
      at: review.submittedAt,
      body: review.body,
      url: review.url || null,
      author: person(review.author),
    })),
    ...inlineFromReviews,
    ...standaloneInline,
  ].filter((comment): comment is Omit<Comment, 'truncated'> => !!comment.at && !!stripHtmlComments(comment.body))
  candidates.sort((a, b) => {
    if (a.at < b.at) {
      return 1
    }
    return a.at > b.at ? -1 : 0
  })
  return candidates
}

export function recentComments(
  comments: RawComment[],
  reviews: RawReview[],
  limit = RECENT_COMMENTS,
  reviewComments: RawReviewComment[] = [],
): Comment[] {
  return mergeComments(comments, reviews, reviewComments)
    .slice(0, limit)
    .map((comment) => ({ ...comment, ...clip(comment.body) }))
}

export function normalizeLabel(label: RawLabel): Label {
  return {
    name: label.name,
    color: label.color && HEX_COLOR.test(label.color) ? label.color.toLowerCase() : null,
    description: label.description || '',
  }
}

// The first project that sets a field gives its value.
function projectFields(items: RawProjectItem[]): Pick<Issue, 'priority' | 'estimate' | 'sprint'> {
  const estimate = items.map((item) => item.estimate?.number).find((value) => typeof value === 'number')
  return {
    priority: items.map((item) => parseNamedColor(item.priority)).find((value) => value !== null) || null,
    estimate: estimate ?? null,
    sprint: items.map((item) => parseSprint(item.sprint)).find((value) => value !== null) || null,
  }
}

// An unknown type color becomes null, and the type shows in neutral colors.
function normalizeIssue(issue: RawIssue): Issue {
  const type = issue.issueType
  return {
    number: issue.number || null,
    title: issue.title,
    url: issue.url,
    type: parseNamedColor(type),
    labels: nodes(issue.labels).map(normalizeLabel),
    ...projectFields(nodes(issue.projectItems)),
  }
}

// Team requests need org read access; without it GitHub returns null and the request is skipped.
function requestedReviewer(request: RawReviewRequest): RequestedReviewer | null {
  const reviewer = request.requestedReviewer
  if (!reviewer) {
    return null
  }
  if (reviewer.__typename === 'Team') {
    return { login: reviewer.name, avatarUrl: reviewer.avatarUrl || null, bot: false, team: true }
  }
  // A mannequin from an imported repository comes back without the fields the query asks for, so it has no login.
  if (typeof reviewer.login !== 'string') {
    return null
  }
  return {
    login: reviewer.login,
    avatarUrl: reviewer.avatarUrl || null,
    bot: reviewer.__typename === 'Bot',
    team: false,
  }
}

// Returns null when the rollup has no contexts (not collected), otherwise the failed checks.
export function failedChecks(rollup: RawRollup | null | undefined): Checks | null {
  const contexts = rollup && rollup.contexts
  if (!contexts) {
    return null
  }
  const failed: FailedCheck[] = []
  for (const context of nodes(contexts)) {
    switch (context.__typename) {
      case 'CheckRun': {
        if (!context.conclusion || !FAILED_CHECK_CONCLUSIONS.has(context.conclusion)) {
          break
        }
        const run = context.checkSuite && context.checkSuite.workflowRun
        failed.push({
          name: context.name,
          workflow: (run && run.workflow && run.workflow.name) || null,
          conclusion: context.conclusion.toLowerCase(),
          url: httpsUrl(context.detailsUrl),
          description: '',
        })
        break
      }
      case 'StatusContext':
        if (FAILED_STATUS_STATES.has(context.state)) {
          failed.push({
            name: context.context,
            workflow: null,
            conclusion: context.state.toLowerCase(),
            url: httpsUrl(context.targetUrl),
            description: context.description || '',
          })
        }
        break
    }
  }
  return { failed: failed, total: contexts.totalCount, complete: !(contexts.pageInfo && contexts.pageInfo.hasNextPage) }
}

function normalizeFile(file: RawChangedFile): { path: string; additions: number; deletions: number } {
  return {
    path: file.path,
    additions: typeof file.additions === 'number' ? Math.max(0, file.additions) : 0,
    deletions: typeof file.deletions === 'number' ? Math.max(0, file.deletions) : 0,
  }
}

export function normalizePullRequest(node: RawPullRequest, { repo = '', projectsAvailable = true } = {}): PullRequest {
  const [commit] = nodes(node.commits)
  const rollup = commit && commit.commit && commit.commit.statusCheckRollup
  const reviews = nodes(node.latestOpinionatedReviews)
  const review = reviewState(reviews)
  const ci = (rollup && CI_BY_ROLLUP[rollup.state]) || 'none'
  const lines = computeLineCounts(
    typeof node.additions === 'number' ? node.additions : 0,
    typeof node.deletions === 'number' ? node.deletions : 0,
    nodes(node.files).map(normalizeFile),
  )
  return {
    repo: repo,
    number: node.number,
    title: node.title,
    url: node.url,
    draft: node.isDraft,
    base: node.baseRefName,
    author: person(node.author),
    assignees: nodes(node.assignees).map((assignee) => person(assignee)!),
    createdAt: node.createdAt,
    updatedAt: node.updatedAt,
    ...lines,
    ci: ci,
    checks: ci === 'failing' ? failedChecks(rollup) : null,
    review: review,
    reviewers: reviews.map((review) => ({
      ...(person(review.author) || { login: GHOST_LOGIN, avatarUrl: null, bot: false }),
      state: review.state || '',
      at: review.submittedAt || null,
    })),
    requestedReviewers: nodes(node.reviewRequests).map(requestedReviewer).filter((reviewer) => reviewer !== null),
    labels: nodes(node.labels).map(normalizeLabel),
    mergeable: (node.mergeable && MERGEABLE_BY_STATE[node.mergeable]) || 'unknown',
    issues: nodes(node.closingIssuesReferences).map(normalizeIssue),
    projects: projectsAvailable ? nodes(node.projectsV2).map((project) => project.title) : null,
    comments: recentComments(nodes(node.comments), nodes(node.reviews)),
  }
}
