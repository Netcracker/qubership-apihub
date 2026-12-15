import { type MutationKey, useIsMutating, useMutation, type UseMutationOptions } from '@tanstack/react-query'
import { v4 as uuidv4 } from 'uuid'

import type { ServiceKey } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import type { VersionStatus } from '@netcracker/qubership-apihub-ui-shared/entities/version-status'
import {
  useGetAgentPrefix,
} from '@netcracker/qubership-apihub-ui-shared/features/system-extensions/useSystemExtensions'

import type { VersionKey } from '@agents/entities/keys'
import { toPublishConfig } from '@agents/entities/publish-config'
import { getServices } from '@agents/entities/services'
import { publishSnapshot } from '@agents/entities/snapshots'
import { NONE_DISCOVERY_STATUS } from '@agents/entities/statuses'
import type { PromotedVersion } from '../../ServicesPageProvider/ServicesPublicationOptionsProvider'
import { type SnapshotRequestTarget, useSnapshotRequestTarget } from '../CreateSnapshotStep/useCreateSnapshot'
import { startServiceBuilds } from '../serviceBuilds'
import { toPromotedVersion } from './servicesToPromote'

const PROMOTE_VERSION_MUTATION_KEY = 'promote-version-mutation-key'

type PromoteVersion = (options: PromoteVersionOptions) => void

type PromoteVersionOptions = Readonly<{
  version: VersionKey
  status: VersionStatus
  serviceKeysByBaselineVersion: Readonly<Record<VersionKey, ServiceKey[]>>
}>

type PromoteVersionActions = Readonly<{
  onPromoted: (promotedVersion: PromotedVersion) => void
  /** Runs when every promote request of the click failed. */
  onFailed: (isDiscoveryExpired: boolean) => void
}>

export function usePromoteVersion(actions: PromoteVersionActions): PromoteVersion {
  const target = useSnapshotRequestTarget()
  const prefix = useGetAgentPrefix()

  const { mutate } = useMutation({
    ...getPromoteVersionMutationOptions(target, prefix),
    // The mutation runs the callbacks also after the step unmounts, so a promotion answered after "Back" still gets
    // its section or its message
    onSuccess: actions.onPromoted,
    // Awaited, so the step keeps its lock while the discovery is read
    onError: async () => actions.onFailed(await isDiscoveryExpired(target, prefix)),
  })

  return mutate
}

/** Whether a promotion of the open namespace and workspace sends its requests, whichever step is open. */
export function useIsPromotingVersion(): boolean {
  return useIsMutating({ mutationKey: getPromoteVersionMutationKey(useSnapshotRequestTarget()) }) > 0
}

function getPromoteVersionMutationOptions(
  target: SnapshotRequestTarget,
  prefix: string,
): UseMutationOptions<PromotedVersion, Error, PromoteVersionOptions> {
  const { agentId, namespaceKey, workspaceKey } = target
  return {
    mutationKey: getPromoteVersionMutationKey(target),
    mutationFn: async ({ version, status, serviceKeysByBaselineVersion }) => {
      const results = await Promise.allSettled(
        Object.entries(serviceKeysByBaselineVersion).map(async ([baselineVersion, serviceKeys]) => {
          const builderId = uuidv4()
          const publishConfigDto = await publishSnapshot(
            agentId!,
            namespaceKey!,
            workspaceKey!,
            true,
            true,
            version,
            baselineVersion,
            serviceKeys,
            builderId,
            prefix,
            status,
          )
          const config = toPublishConfig(publishConfigDto, builderId)
          startServiceBuilds(agentId!, namespaceKey!, workspaceKey!, config)
          return config
        }),
      )
      return toPromotedVersion(
        { version: version, status: status, serviceKeys: Object.values(serviceKeysByBaselineVersion).flat() },
        results,
      )
    },
  }
}

function getPromoteVersionMutationKey({ agentId, namespaceKey, workspaceKey }: SnapshotRequestTarget): MutationKey {
  return [PROMOTE_VERSION_MUTATION_KEY, agentId, namespaceKey, workspaceKey]
}

// The agents-backend returns the same error for an expired discovery as for any other failure, so the status of the
// discovery decides the message
async function isDiscoveryExpired(
  { agentId, namespaceKey, workspaceKey }: SnapshotRequestTarget,
  prefix: string,
): Promise<boolean> {
  try {
    const { status } = await getServices(agentId!, namespaceKey!, workspaceKey!, false, prefix)
    return status === NONE_DISCOVERY_STATUS
  } catch {
    return false
  }
}
