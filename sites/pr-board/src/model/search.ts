// GitHub-style search over derived PRs, and toggling label filters in the query.

import type { DerivedPullRequest } from '../types.ts'

// GitHub-style search: free words plus qualifiers such as label:bug, author:anna-dev, -is:draft, label:"good first issue".
const QUERY_TOKEN = /(-?)(?:([a-z]+):)?(?:"([^"]*)"?|(\S+))/gi
const LABEL_FILTER_KEY = 'label'
const NO_VALUE = 'none'

// Values arrive lowercased. People match part of a login; labels, repositories, and priorities match the whole name,
// as on GitHub, so label:bug never matches "debug".
const includes = (haystack: string, needle: string): boolean => haystack.toLowerCase().includes(needle)
const anyIncludes = (list: string[], needle: string): boolean => list.some((item) => includes(item, needle))
const equals = (name: string, value: string): boolean => name.toLowerCase() === value
// A sprint matches by a whole word of its title, so sprint:42 finds "Sprint 42" but not "Sprint 142".
const hasWord = (title: string, value: string): boolean =>
  title.toLowerCase().split(/[^a-z0-9]+/).includes(value) || equals(title, value)

export interface SearchQualifier {
  hint: string
  test: (pr: DerivedPullRequest, value: string) => boolean
}

export const SEARCH_QUALIFIERS: Record<string, SearchQualifier> = {
  author: { hint: 'author:anna-dev', test: (pr, v) => includes(pr.authorKey, v) },
  assignee: {
    hint: 'assignee:boris-k',
    test: (pr, v) => (v === NO_VALUE ? !pr.assignees.length : anyIncludes(pr.assignees.map((a) => a.login), v)),
  },
  reviewer: {
    hint: 'reviewer:chen-li (reviewed or requested)',
    test: (pr, v) => anyIncludes([...pr.reviewers, ...pr.requestedReviewers].map((r) => r.login), v),
  },
  [LABEL_FILTER_KEY]: {
    hint: 'label:bug, label:"module:ui"',
    test: (pr, v) => (v === NO_VALUE ? !pr.labels.length : pr.labels.some((l) => equals(l.name, v))),
  },
  base: { hint: 'base:develop', test: (pr, v) => includes(pr.base, v) },
  repo: {
    hint: 'repo:widgets, repo:acme/widgets',
    test: (pr, v) => equals(pr.repo, v) || equals(pr.repo.slice(pr.repo.indexOf('/') + 1), v),
  },
  priority: {
    hint: 'priority:high, priority:none (from GitHub Projects)',
    test: (
      pr,
      v,
    ) => (v === NO_VALUE
      ? !pr.issues.some((i) => i.priority)
      : pr.issues.some((i) => !!i.priority && equals(i.priority.name, v))),
  },
  sprint: {
    hint: 'sprint:current, sprint:42, sprint:none',
    test: matchesSprint,
  },
  note: { hint: 'note:tests (your notes)', test: (pr, v) => !!pr.noteText && pr.noteText.includes(v) },
  area: { hint: 'area:be, area:ui, area:other', test: matchesArea },
  ci: { hint: 'ci:failing, ci:running, ci:passing, ci:none', test: (pr, v) => pr.ci.startsWith(v) },
  review: {
    hint: 'review:approved, review:changes, review:none, review:requested (you), review:again',
    test: matchesReview,
  },
  size: {
    hint: 'size:xxs, size:m, size:xl, size:xxxxl',
    test: (pr, v) => equals(pr.size.size, v),
  },
  is: {
    hint: 'is:draft, is:ready, is:mergeable, is:bot, is:conflict, is:stale, is:attention',
    test: (pr, v) =>
      ({
        draft: pr.draft,
        ready: !pr.draft,
        mergeable: pr.readyForMerge,
        bot: pr.bot,
        conflict: pr.mergeable === 'conflicts',
        conflicts: pr.mergeable === 'conflicts',
        stale: pr.stale,
        attention: pr.attention.length > 0,
      } as Record<string, boolean>)[v] === true,
  },
  no: {
    hint: 'no:issue, no:label, no:assignee, no:review',
    test: (pr, v) =>
      ({
        issue: !pr.issues.length,
        label: !pr.labels.length,
        assignee: !pr.assignees.length,
        review: !pr.reviewers.length,
      } as Record<string, boolean>)[v] === true,
  },
}

export interface QueryFilter {
  key: string
  value: string
  negate: boolean
}

export interface QueryWord {
  value: string
  negate: boolean
}

export interface ParsedQuery {
  filters: QueryFilter[]
  words: QueryWord[]
}

export function parseQuery(query: string): ParsedQuery {
  const filters: QueryFilter[] = []
  const words: QueryWord[] = []
  for (const match of query.matchAll(QUERY_TOKEN)) {
    const [, minus, rawKey, quoted, bare] = match
    const value = queryTokenValue(quoted, bare)
    const key = rawKey ? rawKey.toLowerCase() : null
    const negate = minus === '-'
    if (key && SEARCH_QUALIFIERS[key]) {
      if (value) {
        filters.push({ key, value, negate })
      }
    } else if (!key && value.endsWith(':') && SEARCH_QUALIFIERS[value.slice(0, -1)]) {
      // A qualifier still being typed, such as "label:", filters nothing yet.
    } else {
      const word = ((key ? `${key}:` : '') + value).trim()
      if (word) {
        words.push({ value: word, negate: negate })
      }
    }
  }
  return { filters, words }
}

export function matchesQuery(pr: DerivedPullRequest, parsed: ParsedQuery): boolean {
  for (const word of parsed.words) {
    if (pr.searchText.includes(word.value) === word.negate) {
      return false
    }
  }
  for (const filter of parsed.filters) {
    if (SEARCH_QUALIFIERS[filter.key].test(pr, filter.value) === filter.negate) {
      return false
    }
  }
  return true
}

// Adds label:<name> to the query, or removes every positive filter for that label (any case or quoting).
export function toggleLabelFilter(query: string, name: string): string {
  const target = name.toLowerCase()
  const kept: string[] = []
  let removed = false
  for (const match of query.matchAll(QUERY_TOKEN)) {
    const [token, minus, key, quoted, bare] = match
    const value = queryTokenValue(quoted, bare)
    if (minus !== '-' && key && key.toLowerCase() === LABEL_FILTER_KEY && value === target) {
      removed = true
    } else {
      kept.push(token)
    }
  }
  if (removed) {
    return kept.join(' ')
  }
  const token = `${LABEL_FILTER_KEY}:${/[\s"]/.test(name) ? `"${name.replace(/"/g, '')}"` : name}`
  return (`${query.trim()} ${token}`).trim()
}

// Labels the query asks for (label:<name> without a minus), lowercased, so chips of those labels show as active.
export function activeLabelFilters(query: ParsedQuery): Set<string> {
  return new Set(
    query.filters.filter((filter) => filter.key === LABEL_FILTER_KEY && !filter.negate).map((filter) => filter.value),
  )
}

function matchesSprint(pr: DerivedPullRequest, value: string): boolean {
  switch (value) {
    case 'current':
      return pr.inCurrentSprint
    case NO_VALUE:
      return !pr.issues.some((issue) => issue.sprint)
    default:
      return pr.issues.some((issue) => !!issue.sprint && hasWord(issue.sprint.title, value))
  }
}

function matchesArea(pr: DerivedPullRequest, value: string): boolean {
  switch (value) {
    case 'other':
      return !pr.areas.length
    case 'ui':
      return pr.areas.includes('fe')
    default:
      return pr.areas.some((area) => area === value)
  }
}

function matchesReview(pr: DerivedPullRequest, value: string): boolean {
  switch (value) {
    case 'requested':
      return pr.myReview !== null
    case 'again':
      return pr.myReview === 'again'
    default:
      return pr.review.startsWith(value)
  }
}

function queryTokenValue(quoted: string | undefined, bare: string | undefined): string {
  return (quoted !== undefined ? quoted : bare || '').toLowerCase()
}
