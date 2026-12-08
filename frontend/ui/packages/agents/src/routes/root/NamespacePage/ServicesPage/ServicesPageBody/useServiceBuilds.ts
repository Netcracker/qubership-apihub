import type { PublishConfig } from '@agents/entities/publish-config'
import { calculatePreviousVersion } from '@agents/entities/snapshots'
import { useSearchParam } from '@netcracker/qubership-apihub-ui-shared/hooks/searchparams/useSearchParam'
import { WORKSPACE_SEARCH_PARAM } from '@netcracker/qubership-apihub-ui-shared/utils/search-params'
import { onQueryUnauthorized } from '@netcracker/qubership-apihub-ui-shared/utils/security'
import type { QueryFilters } from '@tanstack/query-core'
import { useIsFetching, useQueries } from '@tanstack/react-query'
import { type Remote, wrap } from 'comlink'
import { useParams } from 'react-router'
import type { PackageVersionBuilderWorker } from './package-version-builder-worker'
import Worker from './package-version-builder-worker?worker'

const SERVICE_PUBLISH_DETAILS_QUERY_KEY = 'service-publish-details-query-key'

// Lazily create the build worker on first publish poll so its chunk — and the ddlapi
// parser + libpg-query WASM it loads on first DDL parse — is fetched only when needed,
// not on app load.
// TODO: Move to context?
let builderWorker: Remote<PackageVersionBuilderWorker> | null = null
function getServiceBuilderWorker(): Remote<PackageVersionBuilderWorker> {
  if (!builderWorker) {
    builderWorker = wrap<PackageVersionBuilderWorker>(new Worker())
  }
  return builderWorker
}

export function useServiceBuilds(configs: ReadonlyArray<PublishConfig>): void {
  const { agentId, namespaceKey } = useParams()
  const workspaceKey = useSearchParam(WORKSPACE_SEARCH_PARAM)

  const serviceBuilds = configs.flatMap(({ serviceConfigs, builderId }) =>
    serviceConfigs.map(serviceConfig => ({ serviceConfig, builderId })),
  )
  const results = useQueries({
    queries: serviceBuilds.map(({ serviceConfig, builderId }, index) => ({
      queryKey: [SERVICE_PUBLISH_DETAILS_QUERY_KEY, serviceConfig],
      queryFn: () =>
        getServiceBuilderWorker().publishService({
          agentId: agentId!,
          namespaceKey: namespaceKey!,
          workspaceKey: workspaceKey!,
          serviceConfig: {
            ...serviceConfig,
            previousVersion: calculatePreviousVersion(serviceConfig.previousVersion),
          },
          builderId: builderId,
        }),
      retry: false,
      onError: (error: Error) => onQueryUnauthorized(results[index].refetch)(error),
    })),
  })
}

export function useIsRunningServicePublishDetailsCount(): number {
  const filters: QueryFilters = {
    queryKey: [SERVICE_PUBLISH_DETAILS_QUERY_KEY],
    type: 'all',
  }

  return useIsFetching(filters)
}
