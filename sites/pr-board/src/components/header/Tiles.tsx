import type { FC } from 'react'
import { QUICK } from '../../board/view.ts'
import type { DerivedPullRequest } from '../../types.ts'

interface TilesProps {
  base: DerivedPullRequest[]
  active: string[]
  setQuick: (quick: string[]) => void
  // The token owner; without one the Review requested tile has nobody to count for.
  viewer: string
}

export const Tiles: FC<TilesProps> = ({ base, active, setQuick, viewer }) => {
  return (
    <div className="tiles" role="group" aria-label="Quick filters">
      <button type="button" className="tile" aria-pressed={active.length === 0} onClick={() => setQuick([])}>
        <span className="count">{base.length}</span>
        <span className="label">Open PRs</span>
      </button>
      {QUICK.filter((filter) => filter.id !== 'mine' || viewer).map((filter) => {
        const count = base.filter(filter.test).length
        const again = filter.id === 'mine' ? base.filter((pr) => pr.myReview === 'again').length : 0
        const pressed = active.includes(filter.id)
        return (
          <button
            key={filter.id}
            type="button"
            className={`tile tone-${filter.tone}${count === 0 ? ' zero' : ''}`}
            aria-pressed={pressed}
            title={pressed ? 'Click to remove this filter' : 'Click to show only these'}
            onClick={() =>
              setQuick(
                pressed
                  ? active.filter((id) => id !== filter.id)
                  : active.concat(filter.id),
              )}
          >
            <span className="count">{count}</span>
            <span className="label">{filter.label}</span>
            {again
              ? <span className="label again" title="Re-requested: you reviewed these before">· {again} again</span>
              : null}
          </button>
        )
      })}
    </div>
  )
}
