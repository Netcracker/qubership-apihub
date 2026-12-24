import type { RawProjectItem } from '../../src/github/raw.ts'
import type { Sprint } from '../../src/types.ts'
// A typical board of ordinary PRs, generated instead of copied from a real repository. States rotate by index, so
// every CI, review, conflict, and area state appears; a seeded generator only varies texts, people, and ages.

import { DAY_MS } from '../../src/board/format.ts'
import type { RawIssue, RawPullRequest } from '../../src/github/raw.ts'
import {
  agoFrom,
  bot,
  checks,
  conn,
  ISSUES_URL,
  label,
  PULLS_URL,
  requested,
  review,
  rollup,
  run,
  user,
} from './builders.ts'
import type { FixtureEntry } from './builders.ts'
import { PEOPLE } from './people.ts'

interface SeededRandom {
  next: () => number
  pick: <T>(list: T[]) => T
}

export const TYPICAL_SIZE = 36
const SEED = 20261028
const FIRST_NUMBER = 101
const NUMBER_STEP = 3
const MAX_AGE_DAYS = 25
const FIRST_ISSUE = 400
// Where between opening and now the reviews land, as a fraction of that time.
const REVIEW_POINT = 0.7

// People who open ordinary PRs; the edge-case logins stay in the corner cases.
const AUTHORS = PEOPLE.slice(0, 8)

const AREAS = [
  { scopes: ['portal-backend', 'agent', 'api-linter-service'], tag: '[BE]', module: 'module:portal-backend' },
  { scopes: ['ui', 'api-diff', 'apispec-view'], tag: '[FE]', module: 'module:ui' },
  { scopes: ['ci', 'docs', 'release'], tag: '', module: '' },
]
const TYPES = ['feat', 'fix', 'refactor', 'test', 'perf', 'docs']
// The project fields of a linked issue, rotating: a priority, an estimate, and the current or the last sprint.
const PRIORITIES = [
  { name: 'High', color: 'RED' },
  { name: 'Medium', color: 'YELLOW' },
  { name: 'Low', color: 'GRAY' },
  null,
]
const ESTIMATES = [1, 2, 3, 5, 8, null]
const SPRINT_DAYS = 14

function sprintFor(index: number, now: number): Sprint | null {
  const day = (offset: number): string => new Date(now - offset * DAY_MS).toISOString().slice(0, 10)
  switch (index % 3) {
    case 0:
      return { title: 'Sprint 42', startDate: day(3), duration: SPRINT_DAYS }
    case 1:
      return { title: 'Sprint 41', startDate: day(3 + SPRINT_DAYS), duration: SPRINT_DAYS }
    default:
      return null
  }
}

function projectItem(index: number, now: number): RawProjectItem {
  const sprint = sprintFor(index, now)
  const estimate = ESTIMATES[index % ESTIMATES.length]
  return {
    priority: PRIORITIES[index % PRIORITIES.length],
    estimate: estimate === null ? null : { number: estimate },
    sprint: sprint,
  }
}

// The issue types of the linked issues, rotating; null stands for an organization without issue types.
const ISSUE_TYPES = [{ name: 'Bug', color: 'RED' }, { name: 'Feature', color: 'BLUE' }, {
  name: 'Task',
  color: 'YELLOW',
}, null]
const SUBJECTS = [
  'cache resolved references between builds',
  'show the version in the breadcrumbs',
  'retry webhook delivery',
  'speed up the operations list',
  'validate empty request bodies',
  'keep filters when switching tabs',
  'export the comparison as a file',
  'log slow queries with their plan',
  'trim trailing slashes in server URLs',
  'paginate the package history',
  'drop the unused settings endpoint',
  'explain why a rule failed',
]
const LABELS = [
  label('bug', 'd73a4a', 'Something is not working'),
  label('enhancement', 'a2eeef'),
  label('good first issue', '7057ff', 'Good for newcomers'),
  label('performance', 'fbca04'),
]
const COMMENTS = [
  'Looks good overall. Two small notes inline.',
  'Rebased on `main`, the conflict is gone.',
  'Could you add a test for the **empty** case?\n\n- [x] happy path\n- [ ] empty list',
  'CI is flaky on this job; restarted it.',
  '> Do we need the cache at all?\n\nYes: without it a build takes four times longer.',
]
const CI_STATES = ['SUCCESS', 'FAILURE', 'PENDING', null, 'SUCCESS', 'SUCCESS']
const MERGE_STATES = ['MERGEABLE', 'MERGEABLE', 'CONFLICTING', 'MERGEABLE', 'UNKNOWN', 'MERGEABLE', 'MERGEABLE']
// Rotating additions and deletions spanning all nine PR size tiers (XXS through XXXXL).
const TYPICAL_LINES: [number, number][] = [
  [4, 2],
  [24, 13],
  [58, 26],
  [142, 71],
  [310, 166],
  [540, 316],
  [1180, 667],
  [2940, 1442],
  [4120, 1890],
]

// mulberry32: a tiny seeded generator, enough for varied but repeatable fixtures.
function seeded(seed: number): SeededRandom {
  let state = seed >>> 0
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixedState = state
    mixedState = Math.imul(mixedState ^ (mixedState >>> 15), mixedState | 1)
    mixedState ^= mixedState + Math.imul(mixedState ^ (mixedState >>> 7), mixedState | 61)
    return ((mixedState ^ (mixedState >>> 14)) >>> 0) / 4294967296
  }
  return { next: next, pick: <T>(list: T[]): T => list[Math.floor(next() * list.length)] }
}

function reviewsFor(
  kind: number,
  author: string,
  others: string[],
  at: string,
): Pick<RawPullRequest, 'latestOpinionatedReviews' | 'reviewRequests'> {
  const [first, second] = others.filter((p) => p !== author)
  // One list per kind: approved, nothing yet, changes requested, two approvals, and nothing yet with a request.
  const decided = [[review('APPROVED', first, at)], [], [review('CHANGES_REQUESTED', first, at)], [
    review('APPROVED', first, at),
    review('APPROVED', second, at),
  ], []][kind]
  const waiting = kind === 3 || kind === 4
    ? [requested(others.find((p) => p !== author && p !== first && p !== second)!)]
    : []
  return { latestOpinionatedReviews: conn(decided), reviewRequests: conn(waiting) }
}

export function typicalNodes(now: number): FixtureEntry[] {
  const random = seeded(SEED)
  const ago = agoFrom(now)
  return Array.from({ length: TYPICAL_SIZE }, (_, i): FixtureEntry => {
    const area = AREAS[i % AREAS.length]
    const dependabot = i % 9 === 4
    const author = dependabot ? 'dependabot' : random.pick(AUTHORS)
    const scope = random.pick(area.scopes)
    let title: string
    if (dependabot) {
      title = `chore(deps): bump vite from 8.1.${i} to 8.2.0 in /${area.tag === '[BE]' ? 'backend' : 'frontend'}`
    } else if (i % 10 === 7) {
      title = `Add ${random.pick(SUBJECTS)}`
    } else {
      title = `${random.pick(TYPES)}(${scope}): ${random.pick(SUBJECTS)}`
    }
    const createdAt = ago(Math.floor(random.next() * MAX_AGE_DAYS), Math.floor(random.next() * 23))
    // Activity happens between the opening and now, and the PR's last update is its latest activity.
    const openedMs = Date.parse(createdAt)
    const sinceOpening = (fraction: number): string => new Date(openedMs + fraction * (now - openedMs)).toISOString()
    const commentTimes = Array.from({ length: i % 4 }, () => random.next()).sort().map(sinceOpening)
    const reviewedAt = sinceOpening(REVIEW_POINT)
    const updatedAt = [sinceOpening(random.next()), reviewedAt, ...commentTimes].sort().at(-1)!
    const ci = CI_STATES[i % CI_STATES.length]
    const failed = [
      run(`unit (${scope})`, 'FAILURE', 'CI'),
      ...(i % 4 === 1 ? [run('lint', 'TIMED_OUT', 'Lint')] : []),
    ]
    const issueKind = i % 6
    const labels = [
      ...(area.module && i % 2 === 0 ? [label(area.module, '1d76db')] : []),
      ...(i % 3 === 0 ? [random.pick(LABELS)] : []),
    ]
    const assignees = dependabot ? [] : [user(author)]
    if (!dependabot && i % 5 === 0) {
      assignees.push(user(random.pick(AUTHORS)))
    }
    const closingIssues: RawIssue[] = []
    if (issueKind < 4 && !dependabot) {
      closingIssues.push({
        number: FIRST_ISSUE + i,
        title: `${area.tag ? `${area.tag} ` : ''}Users ask to ${random.pick(SUBJECTS)}`,
        url: ISSUES_URL,
        issueType: ISSUE_TYPES[i % ISSUE_TYPES.length],
        labels: conn(i % 4 === 0 ? [label('customer', 'd93f0b')] : []),
        projectItems: conn([projectItem(i, now)]),
      })
    }
    const [baseAdditions, baseDeletions] = TYPICAL_LINES[(i + Math.floor(i / 9)) % TYPICAL_LINES.length]
    const lockAdditions = dependabot ? 640 : 0
    const lockDeletions = dependabot ? 610 : 0
    const additions = (dependabot ? 3 : baseAdditions) + lockAdditions
    const deletions = (dependabot ? 3 : baseDeletions) + lockDeletions
    const node: RawPullRequest = {
      number: FIRST_NUMBER + i * NUMBER_STEP,
      title: title,
      url: PULLS_URL,
      isDraft: i % 8 === 5,
      createdAt: createdAt,
      updatedAt: updatedAt,
      additions: additions,
      deletions: deletions,
      files: dependabot
        ? {
          pageInfo: { hasNextPage: false },
          nodes: [
            { path: 'package.json', additions: 3, deletions: 3 },
            { path: 'pnpm-lock.yaml', additions: lockAdditions, deletions: lockDeletions },
          ],
        }
        : {
          pageInfo: { hasNextPage: false },
          nodes: [{ path: `src/${scope}/handler.ts`, additions: baseAdditions, deletions: baseDeletions }],
        },
      baseRefName: i % 11 === 6 ? 'develop' : 'main',
      mergeable: MERGE_STATES[i % MERGE_STATES.length],
      author: dependabot ? bot(author) : user(author),
      assignees: conn(assignees),
      labels: conn(labels),
      closingIssuesReferences: conn(closingIssues),
      projectsV2: conn(issueKind === 4 ? [{ title: 'Widgets sprint' }] : []),
      commits: rollup(ci, ci === 'FAILURE' ? checks([...failed, run('build', 'SUCCESS', 'CI')]) : undefined),
      comments: conn(commentTimes.map((at) => ({
        createdAt: at,
        author: user(random.pick(AUTHORS)),
        url: PULLS_URL,
        body: random.pick(COMMENTS),
      }))),
      reviews: conn([]),
      ...reviewsFor(i % 5, author, AUTHORS, reviewedAt),
    }
    return { node: node, note: null }
  })
}
