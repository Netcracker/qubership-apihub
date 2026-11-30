import type { FC } from 'react'
import { NO_PRIORITY } from '../../board/view.ts'
import { sameName } from '../../names.ts'
import { MenuButton } from '../common/MenuButton.tsx'

const MAX_SUMMARY_PRIORITIES = 2
const ALL_LABEL = 'All'

// The Priority filter: the priorities of the linked issues, and No priority.
interface PriorityMenuProps {
  priorities: { name: string; count: number }[]
  noneCount: number
  selected: string[]
  setPriority: (value: string[]) => void
}

export const PriorityMenu: FC<PriorityMenuProps> = ({ priorities, noneCount, selected, setPriority }) => {
  const isOn = (name: string): boolean => selected.some((priority) => sameName(priority, name))
  const toggle = (name: string): void =>
    setPriority(isOn(name) ? selected.filter((priority) => !sameName(priority, name)) : [...selected, name])
  const label = (name: string): string => (name === NO_PRIORITY ? 'No priority' : name)
  let summary = ALL_LABEL
  if (selected.length) {
    summary = selected.length <= MAX_SUMMARY_PRIORITIES ? selected.map(label).join(', ') : `${selected.length} selected`
  }
  const options = [...priorities, { name: NO_PRIORITY, count: noneCount }]

  return (
    <MenuButton label="Priority" summary={summary}>
      {() => (
        <>
          <div className="actions">
            <button type="button" className="btn" onClick={() => setPriority([])}>{ALL_LABEL}</button>
          </div>
          {options.map((option) => (
            <label key={option.name}>
              <input type="checkbox" checked={isOn(option.name)} onChange={() => toggle(option.name)} />
              <span>{label(option.name)}</span>
              <span className="n">{option.count}</span>
            </label>
          ))}
        </>
      )}
    </MenuButton>
  )
}
