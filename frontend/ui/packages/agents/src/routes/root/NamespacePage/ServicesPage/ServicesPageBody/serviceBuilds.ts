import { proxy, type Remote, wrap } from 'comlink'

import { handleAuthentication } from '@netcracker/qubership-apihub-ui-shared/utils/security'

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
    // Only the page can renew an expired session. The worker handles its calls in order, so it has the function before
    // the builds start.
    builderWorker.init(proxy(handleAuthentication))
  }
  return builderWorker
}
