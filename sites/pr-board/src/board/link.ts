// Shared filter configuration lives beside the view in the URL. Legacy appearance parameters remain readable.

import { OFFICIAL_REPO_GROUPS } from '../defaults.ts'
import { areaCriteriaQuery, parseAreaCriteria } from '../model/areas.ts'
import type { AreaCriteriaMap } from '../model/areas.ts'
import { DEFAULT_RULES } from '../model/rules.ts'
import { parseList, splitList, uniqueNames } from '../names.ts'
import { isRepositoryName, MAX_REPOSITORIES } from '../repository.ts'
import type { Settings } from '../settings.ts'
import { cleanBots } from './bots.ts'
import { isColumnId, orderToKeep } from './columns.ts'
import { groupsToText, parseGroupLines } from './groups.ts'
import type { RepoGroup } from './groups.ts'

export { cleanBots, MAX_BOTS } from './bots.ts'

export const LINK_PARAMS = {
  repos: 'repos',
  bots: 'bots',
  hidden: 'hide',
  order: 'cols',
  groups: 'repogroups',
  criteria: 'criteria',
} as const
const MAX_CRITERIA_QUERY_CHARS = 30000

export interface LinkSettings {
  // owner/name; empty shows every repository of the data.
  repos: string[]
  bots: string[]
  // Ids of the hidden columns; undefined when the address does not say, so the saved ones apply.
  hidden?: string[]
  // Every column id in order; undefined when the address does not say, so the saved order applies.
  order?: string[]
  // The repository groups; undefined when the address does not name them, so the saved ones apply.
  groups?: RepoGroup[]
  criteria?: AreaCriteriaMap
}

export function parseLinkSettings(search: string): LinkSettings {
  const params = new URLSearchParams(search)
  const repos = uniqueNames(splitList(params.get(LINK_PARAMS.repos) || '').filter(isRepositoryName)).slice(
    0,
    MAX_REPOSITORIES,
  )
  const hidden = parseHiddenColumns(params.get(LINK_PARAMS.hidden))
  const groups = parseLinkGroups(params.get(LINK_PARAMS.groups))
  const criteria = parseLinkCriteria(params.get(LINK_PARAMS.criteria))
  const cols = params.get(LINK_PARAMS.order)
  const columnIds = splitList(cols || '')
  // A list without a known id, such as one from a newer version, names no order.
  const order = cols && columnIds.some(isColumnId) ? orderToKeep(columnIds) : undefined
  return {
    repos: repos,
    bots: cleanBots(
      params.has(LINK_PARAMS.bots) ? parseList(params.get(LINK_PARAMS.bots) || '') : DEFAULT_RULES.extraBots,
    ),
    hidden: hidden,
    ...(order ? { order } : {}),
    ...(groups ? { groups } : {}),
    ...(criteria ? { criteria } : {}),
  }
}

// Repository names are only letters, digits, and . _ - /, so they stay readable in the link; logins are encoded.
export function linkSettingsQuery(
  link: LinkSettings,
  defaults: RepoGroup[] = OFFICIAL_REPO_GROUPS,
  defaultBots: string[] = DEFAULT_RULES.extraBots,
): string {
  const parts: string[] = []
  if (link.repos.length) {
    parts.push(`${LINK_PARAMS.repos}=${link.repos.join(',')}`)
  }
  const botKey = (bots: string[]): string => bots.map((login) => login.toLowerCase()).sort().join(',')
  if (botKey(link.bots) !== botKey(defaultBots)) {
    parts.push(`${LINK_PARAMS.bots}=${link.bots.map(encodeURIComponent).join(',')}`)
  }
  if (link.groups && groupsToText(link.groups) !== groupsToText(defaults)) {
    parts.push(`${LINK_PARAMS.groups}=${linkGroupsValue(link.groups)}`)
  }
  if (link.criteria) {
    const overrides = areaCriteriaQuery(link.criteria)
    if (overrides) {
      parts.push(`${LINK_PARAMS.criteria}=${encodeURIComponent(overrides)}`)
    }
  }
  return parts.join('&')
}

export function readLinkSettings(): LinkSettings {
  return parseLinkSettings(window.location.search)
}

// Extra bots used to be saved in this browser. They move into the address once, unless the link names its own.
export function moveStoredBots(
  settings: Settings,
  link: LinkSettings,
  botsSpecified = false,
): { settings: Settings; link: LinkSettings; moved: boolean } {
  const stored = settings.rules.extraBots
  if (!stored.length) {
    return { settings: settings, link: link, moved: false }
  }
  return {
    settings: { ...settings, rules: { ...settings.rules, extraBots: [] } },
    link: botsSpecified || link.bots.length ? link : { ...link, bots: cleanBots(stored) },
    moved: true,
  }
}

export function withDefaultBots(link: LinkSettings, bots: string[], explicitlySet = false): LinkSettings {
  return explicitlySet || link.bots.length || !bots.length ? link : { ...link, bots }
}

// Hidden columns live in this browser and in the address. A link that names them wins and is saved; otherwise
// the saved ones go into the address, so a copied link carries the same columns.
export function applyLinkColumns(
  settings: Settings,
  link: LinkSettings,
): { settings: Settings; link: LinkSettings; changed: boolean } {
  if (link.hidden === undefined) {
    return { settings: settings, link: { ...link, hidden: settings.hiddenColumns }, changed: false }
  }
  return { settings: { ...settings, hiddenColumns: link.hidden }, link: link, changed: true }
}

// Repository groups from a link show on this page without being saved, so opening a shared link never replaces the
// viewer's own groups. Without them, the saved groups go into the address, so a copied link carries them.
export function linkWithGroups(link: LinkSettings, saved: RepoGroup[]): LinkSettings {
  return link.groups === undefined ? { ...link, groups: saved } : link
}

// The groups to save when Settings changes: the ones the viewer edited, or else the saved ones, never a link's.
export function groupsToSave(next: RepoGroup[], shown: RepoGroup[], saved: RepoGroup[]): RepoGroup[] {
  return next === shown ? saved : next
}

// The column order works like the hidden columns: a link that names it wins and is saved; otherwise the saved order
// goes into the address, so a copied link carries the same columns in the same order.
export function applyLinkOrder(
  settings: Settings,
  link: LinkSettings,
): { settings: Settings; link: LinkSettings; changed: boolean } {
  if (link.order === undefined) {
    return { settings: settings, link: { ...link, order: settings.columnOrder }, changed: false }
  }
  return { settings: { ...settings, columnOrder: link.order }, link: link, changed: true }
}

function parseHiddenColumns(value: string | null): string[] | undefined {
  const ids = value === null ? [] : splitList(value)
  const known = uniqueNames(ids.filter(isColumnId))
  // An empty hide= shows every column; a list of only unknown ids names nothing.
  return value === null || (ids.length && !known.length) ? undefined : known
}

// Groups in the address: "*Name:owner/name,owner/name;Name:owner/name". Group names hold no ; or ,.
function parseLinkGroups(value: string | null): RepoGroup[] | undefined {
  if (value === null) {
    return undefined
  }
  if (value === '') {
    return []
  }
  const parsed = parseGroupLines(value.split(';').join('\n'))
  return 'groups' in parsed ? parsed.groups : undefined
}

function parseLinkCriteria(encoded: string | null): AreaCriteriaMap | undefined {
  if (encoded === null || encoded.length > MAX_CRITERIA_QUERY_CHARS) {
    return undefined
  }
  try {
    const value: unknown = JSON.parse(encoded)
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return parseAreaCriteria(value)
    }
  } catch { /* A malformed link keeps the saved criteria. */ }
  return undefined
}

function linkGroupsValue(groups: RepoGroup[]): string {
  const keep = (text: string): string =>
    encodeURIComponent(text).replace(/%2F/g, '/').replace(/%2C/g, ',').replace(/%3A/g, ':').replace(/%2A/g, '*')
  return groups.map((group) => keep(`${(group.isDefault ? '*' : '') + group.name}:${group.repos.join(',')}`)).join(';')
}
