import type { FC } from 'react'
import { useState } from 'react'
import { useModal } from '../../hooks/useModal.ts'
import { SETTINGS_BUTTON_ID, TOKEN_HELP_URL } from '../common/ids.ts'

const TOKEN_DIALOG_TITLE_ID = 'token-dialog-title'
const TOKEN_DIALOG_INPUT_ID = 'token-dialog-input'

// Explains how to create a token and takes it. There is no <form>, so browsers do not offer to save the token
// as a password and sync it outside this browser. A click outside does not close it, as with the setup wizard: a stray
// click would count as Not now and keep it from opening again until a reload.
interface TokenDialogProps {
  onSave: (token: string) => void
  onClose: () => void
}

export const TokenDialog: FC<TokenDialogProps> = ({ onSave, onClose }) => {
  const [draft, setDraft] = useState('')
  const { ref, onKeyDown } = useModal(onClose, SETTINGS_BUTTON_ID)
  const save = (): void => {
    const token = draft.trim()
    if (token) {
      onSave(token)
    }
  }

  return (
    <div className="dialog-backdrop">
      <div
        className="token-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={TOKEN_DIALOG_TITLE_ID}
        ref={ref}
        onKeyDown={onKeyDown}
      >
        <h2 id={TOKEN_DIALOG_TITLE_ID}>Add a GitHub token</h2>
        <p>
          The board reads pull requests from GitHub with your own token. It stays in this browser and is sent only to
          api.github.com.
        </p>
        <ol>
          <li>
            Open <a href={TOKEN_HELP_URL} target="_blank" rel="noopener">Create a fine-grained token</a> on GitHub.
          </li>
          <li>
            Give it any name, and an expiry of{' '}
            <strong>366 days or less</strong>. Some enterprises, Netcracker among them, refuse fine-grained tokens with
            a longer lifetime.
          </li>
          <li>
            Under <strong>Repository access</strong>, choose{' '}
            <strong>Public repositories (read-only)</strong>. No other permissions are needed.
          </li>
          <li>
            Click <strong>Generate token</strong> and copy the value that starts with <code>github_pat_</code>.
          </li>
        </ol>
        <label htmlFor={TOKEN_DIALOG_INPUT_ID}>Token</label>
        <input
          id={TOKEN_DIALOG_INPUT_ID}
          type="password"
          autoComplete="off"
          autoFocus
          placeholder="github_pat_…"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              save()
            }
          }}
        />
        <div className="actions">
          <button type="button" className="btn primary" disabled={!draft.trim()} onClick={save}>Save and load</button>
          <button type="button" className="btn" onClick={onClose}>Not now</button>
        </div>
      </div>
    </div>
  )
}
