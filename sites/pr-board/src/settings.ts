// Personal settings, kept in this browser's localStorage. Stored values are untrusted: anything missing or invalid
// falls back to the default, so an old or hand-edited entry never breaks the page.

import { cleanBots } from './board/bots.ts'
import { isColumnId, orderToKeep } from './board/columns.ts'
import { groupNameError, MAX_GROUPS } from './board/groups.ts'
import type { RepoGroup } from './board/groups.ts'
import { completeReviewerOrder, DEFAULT_REVIEWER_ORDER } from './board/reviewers.ts'
import type { ReviewerGroup } from './board/reviewers.ts'
import { OFFICIAL_REPO_GROUPS } from './defaults.ts'
import { AREAS, parseAreaCriteria } from './model/areas.ts'
import { DEFAULT_RULES } from './model/rules.ts'
import type { Rules } from './model/rules.ts'
import { parseList, uniqueNames } from './names.ts'
import { isRepositoryName, MAX_REPOSITORIES } from './repository.ts'

export type Theme = 'system' | 'light' | 'dark'
export type Density = 'comfortable' | 'compact'
export type ReviewColumn = 'code' | 'list'

// Minutes between live loads; 0 turns them off.
type RefreshMinutes = 0 | 2 | 5 | 10 | 30

export interface Settings {
  rules: Rules
  theme: Theme
  density: Density
  // The Review column as a code or as GitHub's Reviewers list.
  reviewColumn: ReviewColumn
  // The order of the reviewer groups in the Reviewers list.
  reviewerOrder: ReviewerGroup[]
  refreshMinutes: RefreshMinutes
  // Labels of the PR and its linked issues show in the table; search finds them either way.
  showLabels: boolean
  // Ids of columns the viewer turned off.
  hiddenColumns: string[]
  // Every column id in the viewer's order, or empty for the default order.
  columnOrder: string[]
  // Named lists of repositories for the Repositories menu.
  repoGroups: RepoGroup[]
}

export const DEFAULT_SETTINGS: Settings = {
  rules: DEFAULT_RULES,
  theme: 'system',
  density: 'comfortable',
  reviewColumn: 'code',
  reviewerOrder: DEFAULT_REVIEWER_ORDER,
  refreshMinutes: 5,
  showLabels: true,
  hiddenColumns: [],
  columnOrder: [],
  repoGroups: OFFICIAL_REPO_GROUPS,
}
export const MIN_STALE_DAYS = 1
export const MAX_STALE_DAYS = 365
export const THEMES: [Theme, string][] = [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']]
export const DENSITIES: [Density, string][] = [['comfortable', 'Comfortable'], ['compact', 'Compact']]
export const REVIEW_COLUMNS: [ReviewColumn, string][] = [['code', 'Code'], ['list', 'Reviewers']]
export const LABEL_CHOICES: [boolean, string][] = [[true, 'Show'], [false, 'Hide']]
export const REFRESH_INTERVALS: [RefreshMinutes, string][] = [[0, 'Off'], [2, '2 min'], [5, '5 min'], [10, '10 min'], [
  30,
  '30 min',
]]

const SETTINGS_KEY = 'apihub-pr-board.settings'

export function isValidStaleDays(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= MIN_STALE_DAYS && value <= MAX_STALE_DAYS
}

function pick<T extends string | number>(value: unknown, options: [T, string][], fallback: T): T {
  const option = options.find(([id]) => id === value)
  return option ? option[0] : fallback
}

function migrateAreaModules(value: unknown): Record<string, unknown> {
  const stored = toStoredObject(value)
  const areas: Record<string, unknown> = {}
  for (const area of AREAS) {
    const list = stored[area.id]
    if (Array.isArray(list)) {
      areas[area.id] = { labels: list, scopes: list }
    }
  }
  return areas
}

// Stored groups are checked like the field checks them; a broken group is dropped and the rest load.
function parseGroups(value: unknown): RepoGroup[] {
  if (!Array.isArray(value)) {
    return []
  }
  const names = new Set<string>()
  return value.flatMap((entry): RepoGroup[] => {
    const group = toStoredObject(entry)
    if (typeof group.name !== 'string' || !group.name.trim() || !Array.isArray(group.repos)) {
      return []
    }
    const name = group.name.trim()
    const repos = uniqueNames(group.repos.filter(isRepositoryName)).slice(0, MAX_REPOSITORIES)
    if (!repos.length || names.has(name.toLowerCase()) || groupNameError(name)) {
      return []
    }
    names.add(name.toLowerCase())
    return [group.isDefault === true ? { name: name, repos: repos, isDefault: true } : { name, repos }]
  }).slice(0, MAX_GROUPS)
}

export function parseSettings(value: unknown, defaultGroups: RepoGroup[] = OFFICIAL_REPO_GROUPS): Settings {
  const stored = toStoredObject(value)
  const rules = toStoredObject(stored.rules)
  return {
    rules: {
      staleDays: isValidStaleDays(rules.staleDays) ? rules.staleDays : DEFAULT_RULES.staleDays,
      checkTitle: typeof rules.checkTitle === 'boolean' ? rules.checkTitle : DEFAULT_RULES.checkTitle,
      requireIssue: typeof rules.requireIssue === 'boolean' ? rules.requireIssue : DEFAULT_RULES.requireIssue,
      extraBots: Array.isArray(rules.extraBots)
        ? parseList(rules.extraBots.filter((login) => typeof login === 'string').join(' '))
        : DEFAULT_RULES.extraBots,
      areaCriteria: parseAreaCriteria(rules.areaCriteria ?? migrateAreaModules(rules.areaModules)),
    },
    theme: pick(stored.theme, THEMES, DEFAULT_SETTINGS.theme),
    density: pick(stored.density, DENSITIES, DEFAULT_SETTINGS.density),
    reviewColumn: pick(stored.reviewColumn, REVIEW_COLUMNS, DEFAULT_SETTINGS.reviewColumn),
    reviewerOrder: Array.isArray(stored.reviewerOrder)
      ? completeReviewerOrder(stored.reviewerOrder)
      : DEFAULT_SETTINGS.reviewerOrder,
    refreshMinutes: pick(stored.refreshMinutes, REFRESH_INTERVALS, DEFAULT_SETTINGS.refreshMinutes),
    showLabels: typeof stored.showLabels === 'boolean' ? stored.showLabels : DEFAULT_SETTINGS.showLabels,
    // An id no column has any more, such as one from an older version, is dropped.
    hiddenColumns: Array.isArray(stored.hiddenColumns)
      ? [...new Set(stored.hiddenColumns.filter((id): id is string => typeof id === 'string' && isColumnId(id)))]
      : [],
    columnOrder: Array.isArray(stored.columnOrder)
      ? orderToKeep(stored.columnOrder.filter((id): id is string => typeof id === 'string'))
      : [],
    repoGroups: Array.isArray(stored.repoGroups) ? parseGroups(stored.repoGroups) : defaultGroups,
  }
}

// The rules behind the Attention count. The area lists only sort PRs into BE and FE, so they are left out.
export function rulesAreDefault(rules: Rules, defaultBots: string[] = DEFAULT_RULES.extraBots): boolean {
  const attention = ({ staleDays, checkTitle, requireIssue, extraBots }: Rules): string =>
    JSON.stringify([
      staleDays,
      checkTitle,
      requireIssue,
      cleanBots(extraBots).map((login) => login.toLowerCase()).sort(),
    ])
  return attention(rules) === attention({ ...DEFAULT_RULES, extraBots: defaultBots })
}

export function loadSettings(defaultGroups: RepoGroup[] = OFFICIAL_REPO_GROUPS): Settings {
  try {
    return parseSettings(JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null'), defaultGroups)
  } catch {
    return { ...DEFAULT_SETTINGS, repoGroups: defaultGroups }
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
  } catch { /* storage is blocked; settings live only for this page load */ }
}

function toStoredObject(value: unknown): Record<string, unknown> {
  return (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
}
