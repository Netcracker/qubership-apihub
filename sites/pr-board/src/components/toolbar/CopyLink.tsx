import type { FC } from 'react'
import { useEffect, useState } from 'react'

const COPIED_FEEDBACK_MS = 1800
const COPY_LABELS = {
  idle: 'Copy link to this view',
  copied: 'Link copied',
  failed: 'Copy the address bar instead',
}

export const CopyLink: FC = () => {
  const [state, setState] = useState<keyof typeof COPY_LABELS>('idle')
  // Both outcomes go back to the plain label after a while, so a failed copy can be tried again.
  useEffect(() => {
    if (state === 'idle') {
      return undefined
    }
    const timer = setTimeout(() => setState('idle'), COPIED_FEEDBACK_MS)
    return () => clearTimeout(timer)
  }, [state])
  // Pages served without HTTPS have no clipboard API at all.
  const copy = (): void => {
    if (!navigator.clipboard) {
      setState('failed')
      return
    }
    navigator.clipboard.writeText(window.location.href).then(() => setState('copied'), () => setState('failed'))
  }
  const label = COPY_LABELS[state]
  // A changed button label is not reliably read out, so the outcome is also said in a status region.
  return (
    <>
      <button type="button" className="btn ghost" onClick={copy}>{label}</button>
      <span className="sr-only" role="status">{state === 'idle' ? '' : label}</span>
    </>
  )
}
