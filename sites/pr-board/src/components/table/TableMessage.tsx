import type { FC } from 'react'
import type { ReactNode } from 'react'
import { LINK_PARAMS } from '../../board/link.ts'
import type { TableMessageKind } from '../../board/repositories.ts'

// What the table body says when it has no rows: loading, no repositories chosen, no group checked, nothing loaded
// yet, a failed load, or no match.

interface TableMessageProps {
  kind: TableMessageKind
  colSpan: number
  onResetView: () => void
  // What a live load is doing, in place of the plain loading line.
  progress?: ReactNode
}

export const TableMessage: FC<TableMessageProps> = ({ kind, colSpan, onResetView, progress }) => {
  return (
    <tr>
      <td colSpan={colSpan}>
        <div className="empty">
          <MessageContent kind={kind} onResetView={onResetView} progress={progress} />
        </div>
      </td>
    </tr>
  )
}

const MessageContent: FC<Omit<TableMessageProps, 'colSpan'>> = ({ kind, onResetView, progress }) => {
  switch (kind) {
    case 'loading':
      return progress ? progress : (
        <span className="loading" role="status">
          <span className="spinner" aria-hidden="true"></span>Loading pull requests…
        </span>
      )
    case 'no-repos':
      return (
        <>
          <strong>Choose the repositories to show</strong>
          <span>
            Add them in Settings, or open a link with <code>{`?${LINK_PARAMS.repos}=owner/name`}</code>.
          </span>
        </>
      )
    case 'no-groups':
      return (
        <>
          <strong>No repository group is checked</strong>
          <span>Check a group in the Repositories menu to load its pull requests.</span>
        </>
      )
    case 'not-loaded':
      return <strong>No pull requests loaded yet</strong>
    case 'load-failed':
      return (
        <>
          <strong>Pull requests could not be loaded</strong>
          <span>The last load failed. The message above says why.</span>
        </>
      )
    case 'no-match':
      return (
        <>
          <strong>No pull requests match this view</strong>
          <span>Try clearing the search or selecting more authors.</span>
          <button type="button" className="btn" onClick={onResetView}>Reset view</button>
        </>
      )
  }
}
