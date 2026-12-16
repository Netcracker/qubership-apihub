import { type Remote, wrap } from 'comlink'

import {
  SESSION_STORAGE_KEY_LAST_IDENTITY_PROVIDER_ID,
  SESSION_STORAGE_KEY_SYSTEM_CONFIGURATION,
} from '@netcracker/qubership-apihub-ui-shared/utils/constants'

import type { AgentKey, NamespaceKey, WorkspaceKey } from '@agents/entities/keys'
import type { PublishConfig } from '@agents/entities/publish-config'
import type { PackageVersionBuilderWorker } from './package-version-builder-worker'
import Worker from './package-version-builder-worker?worker'

// Created on the first build, so that the app does not load the chunk of the worker at startup
let builderWorker: Remote<PackageVersionBuilderWorker> | null = null

/**
 * Builds the services in the browser and publishes the builds. Call it once per config: the portal refuses a second
 * build of a publication.
 */
export function startServiceBuilds(
  agentId: AgentKey,
  namespaceKey: NamespaceKey,
  workspaceKey: WorkspaceKey,
  { serviceConfigs, builderId }: PublishConfig,
): void {
  const worker = getServiceBuilderWorker()
  serviceConfigs.forEach(serviceConfig => {
    // The worker reports a failed build to the portal, so the promise rejects only when that report fails
    worker.publishService({
      agentId: agentId,
      namespaceKey: namespaceKey,
      workspaceKey: workspaceKey,
      serviceConfig: serviceConfig,
      builderId: builderId,
    }).catch(console.error)
  })
}

function getServiceBuilderWorker(): Remote<PackageVersionBuilderWorker> {
  if (!builderWorker) {
    builderWorker = wrap<PackageVersionBuilderWorker>(new Worker())
  }
  // The worker renews an expired session with these values and cannot read the storages itself. It handles the calls in
  // order, so it has the values before the builds start. Every start passes them again, since a sign-in in another tab
  // can change the identity provider.
  builderWorker.init(
    JSON.parse(sessionStorage.getItem(SESSION_STORAGE_KEY_SYSTEM_CONFIGURATION)!),
    localStorage.getItem(SESSION_STORAGE_KEY_LAST_IDENTITY_PROVIDER_ID),
  )
  return builderWorker
}
