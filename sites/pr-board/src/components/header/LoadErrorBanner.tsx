import type { FC } from 'react'
import { splitMessageLinks } from '../../board/messageLinks.ts'
import type { LoadError } from '../../hooks/useLiveLoad.ts'

// Why the last live load failed, in GitHub's words, with its links clickable. When the token is the problem, the
// banner offers to change it.
interface LoadErrorBannerProps {
  error: LoadError
  onChangeToken: () => void
}

export const LoadErrorBanner: FC<LoadErrorBannerProps> = ({ error, onChangeToken }) => {
  return (
    <div className="banner bad" role="alert">
      <span>
        Refresh failed. {splitMessageLinks(error.message).map((part, index) => (part.url
          ? <a key={index} href={part.url} target="_blank" rel="noopener noreferrer">{part.text}</a>
          : <span key={index}>{part.text}</span>)
        )}
      </span>
      {error.tokenRefused && (
        <button type="button" className="btn banner-action" onClick={onChangeToken}>Change token</button>
      )}
    </div>
  )
}
