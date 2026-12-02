import type { FC } from 'react'
import { groupColor, groupsSummary } from '../../board/groups.ts'
import type { RepoGroup } from '../../board/groups.ts'
import { MenuButton } from '../common/MenuButton.tsx'

// The Repositories menu: a checkbox per group from Settings, and Ungrouped. It shows only the rows of the
// checked groups. A group's entry has the tint its repository names show.
interface RepositoriesMenuProps {
  groups: RepoGroup[]
  options: string[]
  checked: string[]
  counts: Map<string, number>
  setChecked: (checked: string[]) => void
}

export const RepositoriesMenu: FC<RepositoriesMenuProps> = ({ groups, options, checked, counts, setChecked }) => {
  const toggle = (name: string): void =>
    setChecked(checked.includes(name) ? checked.filter((n) => n !== name) : [...checked, name])
  const title = (name: string): string => {
    const group = groups.find((g) => g.name === name)
    return group ? group.repos.join(', ') : 'Repositories in no group'
  }
  return (
    <MenuButton label="Repositories" summary={groupsSummary(checked, options)}>
      {() => (
        <>
          <div className="actions">
            <button type="button" className="btn" onClick={() => setChecked(options)}>All</button>
            <button type="button" className="btn" onClick={() => setChecked([])}>None</button>
          </div>
          {options.map((name) => {
            const tint = groupColor(groups, name)
            return (
              <label
                key={name}
                title={title(name)}
                className={tint === null ? undefined : 'tinted'}
                style={tint === null ? undefined : { background: `var(--group-${tint})` }}
              >
                <input type="checkbox" checked={checked.includes(name)} onChange={() => toggle(name)} />
                <span>{name}</span>
                <span className="n">{counts.get(name) ?? ''}</span>
              </label>
            )
          })}
        </>
      )}
    </MenuButton>
  )
}
