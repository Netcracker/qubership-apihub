import { type Dispatch, type SetStateAction, useCallback, useState } from 'react'
import { useParams } from 'react-router'

import { useSearchParam } from '@netcracker/qubership-apihub-ui-shared/hooks/searchparams/useSearchParam'
import { WORKSPACE_SEARCH_PARAM } from '@netcracker/qubership-apihub-ui-shared/utils/search-params'

type WizardState<T> = Readonly<{
  wizardKey: string
  state: T
}>

/**
 * A state of the wizard that belongs to the cloud, the namespace, and the workspace of the URL, and returns to
 * `initialState` when the URL names others. The setter changes only the state of the wizard it was returned for, so a
 * request answered after such a change does not reach the wizard that is open by then.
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

function useWizardKey(): string {
  const { agentId = '', namespaceKey = '' } = useParams()
  const workspaceKey = useSearchParam(WORKSPACE_SEARCH_PARAM) ?? ''
  return [agentId, namespaceKey, workspaceKey].join('/')
}
