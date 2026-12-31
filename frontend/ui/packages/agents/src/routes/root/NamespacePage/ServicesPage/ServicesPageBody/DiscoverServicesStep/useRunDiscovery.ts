import { type MutationKey, useIsMutating, useMutation } from '@tanstack/react-query'
import { useParams } from 'react-router'

import {
  useGetAgentPrefix,
} from '@netcracker/qubership-apihub-ui-shared/features/system-extensions/useSystemExtensions'
import { useSearchParam } from '@netcracker/qubership-apihub-ui-shared/hooks/searchparams/useSearchParam'
import { WORKSPACE_SEARCH_PARAM } from '@netcracker/qubership-apihub-ui-shared/utils/search-params'

import { runServiceDiscovery } from '@agents/entities/services'
import { useInvalidateServices } from '../../../useServices'

const RUN_DISCOVERY_MUTATION_KEY = 'run-discovery-mutation-key'

type RunDiscovery = () => void

type RunDiscoveryActions = Readonly<{
  onStarted: () => void
  onFailed: (error: Error) => void
}>

export function useRunDiscovery({ onStarted, onFailed }: RunDiscoveryActions): RunDiscovery {
  const { agentId, namespaceKey } = useParams()
  const workspaceKey = useSearchParam(WORKSPACE_SEARCH_PARAM)

  const invalidateServices = useInvalidateServices()
  const prefix = useGetAgentPrefix()

  const { mutate } = useMutation<void, Error | undefined>({
    mutationKey: useRunDiscoveryMutationKey(),
    mutationFn: () => runServiceDiscovery(agentId!, namespaceKey!, workspaceKey!, prefix),
    onSuccess: () => {
      onStarted()
      // The mutation waits for the services, so Discover Services stays in progress until they report the discovery
      return invalidateServices()
    },
    // A 401 rejects with no error, and the sign-in takes over from there
    onError: error => {
      if (error) {
        onFailed(error)
      }
    },
  })

  return mutate
}

/** Whether the start request of a discovery of the open namespace and workspace runs. */
export function useIsStartingDiscovery(): boolean {
  return useIsMutating({ mutationKey: useRunDiscoveryMutationKey() }) > 0
}

function useRunDiscoveryMutationKey(): MutationKey {
  const { agentId, namespaceKey } = useParams()
  return [RUN_DISCOVERY_MUTATION_KEY, agentId, namespaceKey, useSearchParam(WORKSPACE_SEARCH_PARAM)]
}
