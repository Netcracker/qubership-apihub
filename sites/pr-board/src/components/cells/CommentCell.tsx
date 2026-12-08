import type { FC } from 'react'
import { useContext } from 'react'
import { displayLogin, formatAgo, plural } from '../../board/format.ts'
import { PrNameContext } from '../../context.ts'
import { useAllComments } from '../../hooks/useAllComments.ts'
import { sidePanelStyle, usePopover } from '../../hooks/usePopover.ts'
import { markdownText, renderMarkdown } from '../../markdown.ts'
import type { DerivedPullRequest } from '../../types.ts'
import { Avatar } from '../common/Avatar.tsx'

// Comments open in a panel along the right edge of the window, so long reports have the full height, and wide enough
// for code and tables; a narrow window gets its whole width.
const COMMENTS_PANEL_PX = 800
const COMMENTS_PANEL_STYLE = sidePanelStyle(COMMENTS_PANEL_PX)

interface CommentCellProps {
  pr: DerivedPullRequest
  now: number
}

const shortPath = (path: string): string => path.slice(path.lastIndexOf('/') + 1)

export const CommentCell: FC<CommentCellProps> = ({ pr, now }) => {
  const prName = useContext(PrNameContext)
  const latest = pr.latestComment
  const { open, ref, toggle } = usePopover(COMMENTS_PANEL_PX, !!latest)
  const allComments = useAllComments(pr, open)
  // A comment that is only an image has no text to preview, but it is still a comment.
  if (!latest) {
    return <span className="dash">No comments</span>
  }
  // The comments loaded with the PR show until the full list arrives.
  const full = allComments.status === 'ready' && allComments.comments.length ? allComments.comments : null
  const shown = full || pr.comments
  let title = 'Last comment'
  if (full) {
    title = plural(full.length, 'comment')
  } else if (pr.comments.length > 1) {
    title = `Last ${pr.comments.length} comments`
  }
  return (
    <div className="comment-wrap" ref={ref}>
      {
        /* The name starts with what it opens and goes on with what the cell shows, so nothing visible is hidden
          from screen readers. */
      }
      <button type="button" className="comment-preview" aria-expanded={open} onClick={toggle}>
        <span className="sr-only">{`Comments on ${prName}: `}</span>
        <span className="comment-head">
          {latest.author
            ? (
              <>
                <Avatar actor={latest.author} small />
                <span>{displayLogin(latest.author)}</span>
              </>
            )
            : null}
          <span>· {formatAgo(latest.at, now)}</span>
          {latest.path
            ? <span className="comment-path mono" title={latest.path}>{shortPath(latest.path)}</span>
            : null}
          {pr.comments.length > 1 ? <span className="comment-more">+{pr.comments.length - 1}</span> : null}
        </span>
        <span className="comment-body">{markdownText(latest.body)}</span>
      </button>
      {open
        ? (
          <div
            className="popover comments-popover"
            role="dialog"
            aria-label={`Comments on ${prName}`}
            style={COMMENTS_PANEL_STYLE}
          >
            <div className="panel-head">
              <strong className="popover-title">{title} · {prName}</strong>
              <button type="button" className="btn icon-only" aria-label="Close" onClick={toggle}>×</button>
            </div>
            {allComments.status === 'loading' ? <p className="muted" role="status">Loading all comments…</p> : null}
            {allComments.status === 'error'
              ? (
                <p className="muted" role="status">
                  Showing the latest only. Cannot load the rest: {allComments.error}
                </p>
              )
              : null}
            {shown.map((comment, index) => (
              <article key={`${comment.url || 'comment'}:${index}`} className="comment-full">
                <header>
                  {comment.author
                    ? (
                      <>
                        <Avatar actor={comment.author} small />
                        <span className="who">{displayLogin(comment.author)}</span>
                      </>
                    )
                    : <span className="who">Unknown author</span>}
                  <span className="when" title={new Date(comment.at).toUTCString()}>{formatAgo(comment.at, now)}</span>
                  {comment.path ? <code className="comment-file">{comment.path}</code> : null}
                  {comment.url ? <a href={comment.url} target="_blank" rel="noopener">Open on GitHub</a> : null}
                </header>
                {/* Sanitized by DOMPurify in renderMarkdown. */}
                <div
                  className="comment-text markdown"
                  dangerouslySetInnerHTML={{ __html: renderMarkdown(comment.body) }}
                />
                {comment.truncated
                  ? <div className="comment-cut">The comment is longer; open it on GitHub to read the rest.</div>
                  : null}
              </article>
            ))}
            {allComments.status === 'ready' && !allComments.complete
              ? <p className="muted">The list is longer than the board loads. Open the PR on GitHub for the rest.</p>
              : null}
            <a className="popover-footer" href={pr.url} target="_blank" rel="noopener">
              Open the conversation on GitHub
            </a>
          </div>
        )
        : null}
    </div>
  )
}
