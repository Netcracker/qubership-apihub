import type { FC, ReactElement } from 'react'
import {
  AUTHOR_GROUPS,
  AUTHOR_PRESET_LABELS,
  AuthorPreset,
  authorsSummary,
  chosenAuthorGroups,
  PEOPLE_LABEL,
  toggleAuthor,
} from '../../board/authors.ts'
import type { AuthorEntry, AuthorsFilter } from '../../board/authors.ts'
import { displayLogin } from '../../board/format.ts'
import { GHOST_LOGIN } from '../../types.ts'
import { Avatar } from '../common/Avatar.tsx'
import { MenuButton } from '../common/MenuButton.tsx'

interface AuthorMenuProps {
  authors: AuthorEntry[]
  selected: Set<string>
  mode: AuthorsFilter
  setAuthors: (value: AuthorsFilter) => void
  viewer: string
}

export const AuthorMenu: FC<AuthorMenuProps> = ({ authors, selected, mode, setAuthors, viewer }) => {
  const summary = authorsSummary(mode, selected)
  const chosenGroups = chosenAuthorGroups(mode)
  const toggle = (login: string): void => setAuthors(toggleAuthor(login, selected, authors, mode))
  const group = (title: string, list: AuthorEntry[]): ReactElement | null => (list.length
    ? (
      <>
        <div className="group">{title}</div>
        {list.map((a) => (
          <label key={a.login} className="author-option">
            <input type="checkbox" checked={selected.has(a.login)} onChange={() => toggle(a.login)} />
            <Avatar actor={a.actor} small />
            <span>{a.actor ? displayLogin(a.actor) : GHOST_LOGIN}</span>
            <span className="n">{a.count}</span>
          </label>
        ))}
      </>
    )
    : null)

  return (
    <MenuButton label="Authors" summary={summary}>
      {() => (
        <>
          <div className="actions">
            <button
              type="button"
              className="btn"
              disabled={!viewer}
              aria-pressed={mode === AuthorPreset.Me}
              title={viewer
                ? `Show pull requests opened by ${viewer}`
                : 'Load live data with your token to identify your pull requests'}
              onClick={() => setAuthors(AuthorPreset.Me)}
            >
              {AUTHOR_PRESET_LABELS[AuthorPreset.Me]}
            </button>
            <button type="button" className="btn" onClick={() => setAuthors(null)}>{PEOPLE_LABEL}</button>
            <button type="button" className="btn" onClick={() => setAuthors(AuthorPreset.Bots)}>
              {AUTHOR_PRESET_LABELS[AuthorPreset.Bots]}
            </button>
            <button type="button" className="btn" onClick={() => setAuthors(AuthorPreset.All)}>
              {AUTHOR_PRESET_LABELS[AuthorPreset.All]}
            </button>
            <button type="button" className="btn" onClick={() => setAuthors([])}>Clear</button>
          </div>
          <div role="group" aria-label="Author categories">
            {AUTHOR_GROUPS.map(([id, label]) => (
              <label key={id}>
                <input
                  type="checkbox"
                  checked={chosenGroups.includes(id)}
                  onChange={() => {
                    setAuthors({
                      groups: chosenGroups.includes(id)
                        ? chosenGroups.filter((group) => group !== id)
                        : [...chosenGroups, id],
                    })
                  }}
                />
                {label}
              </label>
            ))}
          </div>
          {group(PEOPLE_LABEL, authors.filter((a) => !a.bot))}
          {group(AUTHOR_PRESET_LABELS[AuthorPreset.Bots], authors.filter((a) => a.bot))}
        </>
      )}
    </MenuButton>
  )
}
