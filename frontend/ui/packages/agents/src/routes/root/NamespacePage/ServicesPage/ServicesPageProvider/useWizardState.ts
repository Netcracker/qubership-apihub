import { type Dispatch, type SetStateAction, useCallback, useState } from 'react'

import type { Key } from '@agents/entities/keys'
import { useWizardTarget } from './useWizardTarget'

type WizardState<T> = Readonly<{
  wizardKey: Key
  state: T
}>

/**
 * A state of the wizard that belongs to the cloud, the namespace, and the workspace of the URL, and returns to
 * `initialState` when the URL names others. The setter works only while the URL names the cloud, the namespace, and
 * the workspace it was returned for, so a late answer to a request of one workspace does not change the wizard of
 * another.
 */
export function useWizardState<T>(initialState: T): [T, Dispatch<SetStateAction<T>>] {
  const wizardKey = useWizardKey()
  const [wizardState, setWizardState] = useState<WizardState<T>>({ wizardKey: wizardKey, state: initialState })

  // Set during the render, not in an effect, so that no child renders the state of another workspace
  if (wizardState.wizardKey !== wizardKey) {
    setWizardState({ wizardKey: wizardKey, state: initialState })
  }

  const setState = useCallback((action: SetStateAction<T>): void => {
    setWizardState(current => {
      if (current.wizardKey !== wizardKey) {
        return current
      }
      return { wizardKey: wizardKey, state: action instanceof Function ? action(current.state) : action }
    })
  }, [wizardKey])

  return [wizardState.state, setState]
}

function useWizardKey(): Key {
  const { agentId, namespaceKey, workspaceKey } = useWizardTarget()
  return [agentId, namespaceKey, workspaceKey].join('/')
}
