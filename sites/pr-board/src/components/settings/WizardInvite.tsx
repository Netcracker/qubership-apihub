import type { FC } from 'react'
const WIZARD_INVITE_TITLE_ID = 'wizard-invite-title'

// A small card on the first visit that offers the setup wizard instead of opening it, so the board shows first.
// Either button answers it for good in this browser.
interface WizardInviteProps {
  onStart: () => void
  onDismiss: () => void
}

export const WizardInvite: FC<WizardInviteProps> = ({ onStart, onDismiss }) => {
  return (
    <aside className="wizard-invite" aria-labelledby={WIZARD_INVITE_TITLE_ID}>
      <strong id={WIZARD_INVITE_TITLE_ID}>New here?</strong>
      <p>Take a short tour of how the board can look: theme, row density, the Review column, and labels.</p>
      <div className="actions">
        <button type="button" className="btn primary" onClick={onStart}>Take the tour</button>
        <button type="button" className="btn ghost" onClick={onDismiss}>Not now</button>
      </div>
    </aside>
  )
}
