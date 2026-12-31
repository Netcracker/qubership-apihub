import { useParams } from 'react-router'

import { useSearchParam } from '@netcracker/qubership-apihub-ui-shared/hooks/searchparams/useSearchParam'
import { WORKSPACE_SEARCH_PARAM } from '@netcracker/qubership-apihub-ui-shared/utils/search-params'

import type { AgentKey, NamespaceKey, WorkspaceKey } from '@agents/entities/keys'

export type WizardTarget = Readonly<{
  agentId: AgentKey | undefined
  namespaceKey: NamespaceKey | undefined
  workspaceKey: WorkspaceKey | undefined
}>

export function useWizardTarget(): WizardTarget {
  const { agentId, namespaceKey } = useParams()
  const workspaceKey = useSearchParam(WORKSPACE_SEARCH_PARAM)
  return { agentId: agentId, namespaceKey: namespaceKey, workspaceKey: workspaceKey }
}
