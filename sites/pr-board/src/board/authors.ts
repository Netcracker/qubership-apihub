// The author menu: who opened the shown PRs and which of them are chosen.

import { SERVICE_ACCOUNT } from '../defaults.ts'
import { sameName } from '../names.ts'
import type { Actor, DerivedPullRequest } from '../types.ts'

export const AuthorPreset = { All: 'all', Bots: 'bots', Me: 'me' } as const
export type AuthorPreset = typeof AuthorPreset[keyof typeof AuthorPreset]

export const AuthorGroup = {
  Humans: 'humans',
  Service: 'service',
  Dependabot: 'dependabot',
  Renovate: 'renovate',
  OtherBots: 'other-bots',
} as const
export type AuthorGroup = typeof AuthorGroup[keyof typeof AuthorGroup]

export const AUTHOR_GROUPS = [
  [AuthorGroup.Humans, 'Humans'],
  [AuthorGroup.Service, SERVICE_ACCOUNT],
  [AuthorGroup.Dependabot, 'Dependabot'],
  [AuthorGroup.Renovate, 'Renovate'],
  [AuthorGroup.OtherBots, 'Other bots'],
] as const
export const AUTHOR_GROUP_IDS = Object.values(AuthorGroup)
export const AUTHOR_PRESETS = Object.values(AuthorPreset)

// Labels of the Authors menu: its buttons, its section headings, and the summary on the menu button.
export const PEOPLE_LABEL = 'People'
export const AUTHOR_PRESET_LABELS: Record<AuthorPreset, string> = {
  [AuthorPreset.All]: 'Everyone',
  [AuthorPreset.Bots]: 'Bots',
  [AuthorPreset.Me]: 'Me',
}
const NOBODY_LABEL = 'Nobody'

// Authors: null shows people, presets select a category or the viewer, and lists select logins or groups.
export type AuthorsFilter = null | AuthorPreset | string[] | { groups: AuthorGroup[] }

// Lowercase logins with a group of their own. GitHub logins are case-insensitive.
const KNOWN_AUTHOR_GROUPS = new Map<string, AuthorGroup>([
  [SERVICE_ACCOUNT.toLowerCase(), AuthorGroup.Service],
  ['dependabot', AuthorGroup.Dependabot],
  ['dependabot[bot]', AuthorGroup.Dependabot],
  ['renovate', AuthorGroup.Renovate],
  ['renovate[bot]', AuthorGroup.Renovate],
])

export function isAuthorPreset(value: string): value is AuthorPreset {
  return AUTHOR_PRESETS.some((preset) => preset === value)
}

export function authorGroup(author: AuthorEntry): AuthorGroup {
  return KNOWN_AUTHOR_GROUPS.get(author.login.toLowerCase())
    ?? (author.bot ? AuthorGroup.OtherBots : AuthorGroup.Humans)
}

export function chosenAuthorGroups(mode: AuthorsFilter): AuthorGroup[] {
  switch (mode) {
    case null:
      return [AuthorGroup.Humans]
    case AuthorPreset.All:
      return AUTHOR_GROUP_IDS
    case AuthorPreset.Bots:
      return AUTHOR_GROUP_IDS.filter((id) => id !== AuthorGroup.Humans)
    case AuthorPreset.Me:
      return []
    default:
      return Array.isArray(mode) ? [] : mode.groups
  }
}

export interface AuthorEntry {
  login: string
  actor: Actor | null
  bot: boolean
  count: number
}

export function collectAuthors(prs: DerivedPullRequest[]): AuthorEntry[] {
  const byLogin = new Map<string, AuthorEntry>()
  for (const pr of prs) {
    const entry = byLogin.get(pr.authorKey) || { login: pr.authorKey, actor: pr.author, bot: pr.bot, count: 0 }
    entry.count += 1
    byLogin.set(pr.authorKey, entry)
  }
  return Array.from(byLogin.values()).sort((a, b) => a.login.localeCompare(b.login, 'en', { sensitivity: 'base' }))
}

export function selectedAuthors(mode: AuthorsFilter, authors: AuthorEntry[], viewer = ''): Set<string> {
  const logins = (keep: (author: AuthorEntry) => boolean): Set<string> =>
    new Set(authors.filter(keep).map((author) => author.login))
  const inGroups = (groups: AuthorGroup[]): Set<string> => logins((author) => groups.includes(authorGroup(author)))
  switch (mode) {
    case AuthorPreset.Me:
      return logins((author) => sameName(author.login, viewer))
    case null:
    case AuthorPreset.All:
    case AuthorPreset.Bots:
      return inGroups(chosenAuthorGroups(mode))
    default:
      // A chosen login without open PRs in the current data is left out, so counts match what is shown.
      return Array.isArray(mode)
        ? logins((author) => mode.some((chosen) => sameName(chosen, author.login)))
        : inGroups(mode.groups)
  }
}

// What the Authors button says about the choice.
export function authorsSummary(mode: AuthorsFilter, selected: Set<string>): string {
  switch (mode) {
    case null:
      return PEOPLE_LABEL
    case AuthorPreset.All:
    case AuthorPreset.Bots:
    case AuthorPreset.Me:
      return AUTHOR_PRESET_LABELS[mode]
    default:
      if (!Array.isArray(mode)) {
        return mode.groups.length
          ? AUTHOR_GROUPS.filter(([id]) => mode.groups.includes(id)).map(([, label]) => label).join(', ')
          : NOBODY_LABEL
      }
      if (selected.size === 0) {
        return NOBODY_LABEL
      }
      if (selected.size === 1) {
        return Array.from(selected)[0]
      }
      return `${selected.size} selected`
  }
}

// The choice after one author is checked or unchecked. Chosen logins without open PRs stay chosen, and a
// choice that equals a preset, with nothing else chosen, becomes that preset.
export function toggleAuthor(
  login: string,
  selected: Set<string>,
  authors: AuthorEntry[],
  mode: AuthorsFilter = null,
): AuthorsFilter {
  const checked = withToggled(selected, login)
  const absent = absentLogins(mode, authors)
  const chosen = [...authors.map((author) => author.login).filter((author) => checked.has(author)), ...absent]
  if (absent.length || checked.size === 0) {
    return chosen
  }
  const preset = PRESET_MEMBERS.find(([, isMember]) => sameLogins(authors.filter(isMember), checked))
  return preset ? preset[0] : chosen
}

// The presets a hand-made choice turns into, in priority order, and which authors each one covers.
const PRESET_MEMBERS: [null | AuthorPreset, (author: AuthorEntry) => boolean][] = [
  [null, isHuman],
  [AuthorPreset.All, () => true],
  [AuthorPreset.Bots, (author) => !isHuman(author)],
]

function withToggled(logins: Set<string>, login: string): Set<string> {
  const next = new Set(logins)
  if (next.has(login)) {
    next.delete(login)
  } else {
    next.add(login)
  }
  return next
}

// Logins chosen in the address that have no open PR in the current data.
function absentLogins(mode: AuthorsFilter, authors: AuthorEntry[]): string[] {
  if (!Array.isArray(mode)) {
    return []
  }
  return mode.filter((chosen) => !authors.some((author) => sameName(author.login, chosen)))
}

function sameLogins(authors: AuthorEntry[], logins: Set<string>): boolean {
  return authors.length === logins.size && authors.every((author) => logins.has(author.login))
}

function isHuman(author: AuthorEntry): boolean {
  return authorGroup(author) === AuthorGroup.Humans
}
