// How the board shows CI, review, conflict, and merge-readiness states: short codes, labels, tones, and sort ranks.

import type { CiState, MergeState, PullRequest, ReviewState } from '../types.ts'

// The reviewer state that stands behind each review code; the pill counts these reviewers.
export const DECISION_BY_REVIEW: Record<ReviewState, string | null> = {
  approved: 'APPROVED',
  'changes_requested': 'CHANGES_REQUESTED',
  none: null,
}
export const REVIEW_SECTIONS = [
  { state: 'APPROVED', title: 'Approved by' },
  { state: 'CHANGES_REQUESTED', title: 'Changes requested by' },
  { state: 'DISMISSED', title: 'Dismissed reviews' },
]

export interface StateInfo {
  short: string
  label: string
  tone: string
  rank: number
  hint?: string
}

// Cells show the short code; the full label is in the tooltip, the accessible name, and the legend.
export const CI: Record<CiState, StateInfo> = {
  failing: { short: 'F', label: 'Failing', tone: 'bad', rank: 0, hint: 'At least one check failed' },
  running: { short: 'R', label: 'Running', tone: 'warn running', rank: 1, hint: 'Checks are still running' },
  none: { short: '—', label: 'No checks', tone: 'idle', rank: 2, hint: 'No checks reported for the last commit' },
  passing: { short: 'P', label: 'Passing', tone: 'good', rank: 3, hint: 'All checks passed' },
}
export const REVIEW: Record<ReviewState, StateInfo> = {
  'changes_requested': { short: 'CR', label: 'Changes requested', tone: 'bad', rank: 0 },
  none: { short: '—', label: 'No approval', tone: 'idle', rank: 1 },
  approved: { short: '✓', label: 'Approved', tone: 'good', rank: 2 },
}
export const MERGE: Record<MergeState, StateInfo> = {
  conflicts: { short: 'C', label: 'Conflicts', tone: 'bad', rank: 0, hint: 'Rebase or merge the target branch' },
  unknown: { short: '?', label: 'Checking', tone: 'idle', rank: 1, hint: 'GitHub has not computed mergeability yet' },
  clean: { short: 'OK', label: 'No conflicts', tone: 'good', rank: 2, hint: 'Merges cleanly into the target branch' },
}
export const READY_FOR_MERGE: Record<'no' | 'yes', StateInfo> = {
  no: { short: 'No', label: 'Not ready', tone: 'idle', rank: 0, hint: 'Needs approval, passing CI, and no conflicts' },
  yes: {
    short: 'Yes',
    label: 'Ready for merge',
    tone: 'good',
    rank: 1,
    hint: 'Approved, CI passing, and no conflicts',
  },
}
export const LEGEND: [string, Record<string, StateInfo>][] = [
  ['CI', CI],
  ['Review', REVIEW],
  ['Conflicts', MERGE],
  ['Ready for merge', READY_FOR_MERGE],
]

export function readyForMergeState(
  pr: Pick<PullRequest, 'draft' | 'ci' | 'review' | 'mergeable'> & { readyForMerge: boolean },
): StateInfo {
  if (pr.readyForMerge) {
    return READY_FOR_MERGE.yes
  }
  const blockers: string[] = []
  if (pr.draft) {
    blockers.push('draft')
  }
  if (pr.review === 'changes_requested') {
    blockers.push('changes requested')
  } else if (pr.review !== 'approved') {
    blockers.push('no approval')
  }
  if (pr.ci !== 'passing') {
    blockers.push(`CI ${CI[pr.ci].label.toLowerCase()}`)
  }
  if (pr.mergeable === 'conflicts') {
    blockers.push('merge conflicts')
  } else if (pr.mergeable !== 'clean') {
    blockers.push('mergeability pending')
  }
  return { ...READY_FOR_MERGE.no, hint: blockers.join(', ') }
}
