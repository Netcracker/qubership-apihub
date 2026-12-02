import { useMemo } from 'react'
import { useQueries, useQuery, useQueryClient, type UseQueryOptions } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'
import type {
  SnapshotPublicationInfo,
  SnapshotPublicationInfoDto,
} from '@agents/entities/snapshot-publication-info'
import {
  EMPTY_SNAPSHOT_PUBLICATION_INFO,
  getSnapshotPublicationInfo, toSnapshotPublicationInfo,
} from '@agents/entities/snapshot-publication-info'
import type {
  InvalidateQuery,
  IsInitialLoading,
  IsLoading,
  IsSuccess,
} from '@netcracker/qubership-apihub-ui-shared/utils/aliases'
import type { SnapshotKey } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { WORKSPACE_SEARCH_PARAM } from '@netcracker/qubership-apihub-ui-shared/utils/search-params'
import { useSearchParam } from '@netcracker/qubership-apihub-ui-shared/hooks/searchparams/useSearchParam'
import {
  useGetAgentPrefix,
} from '@netcracker/qubership-apihub-ui-shared/features/system-extensions/useSystemExtensions'

const SNAPSHOT_PUBLICATION_INFO_QUERY_KEY = 'snapshot-publish-info-query-key'

type SnapshotPublicationInfoQueryState = {
  snapshotPublicationInfo: SnapshotPublicationInfo
  isLoading: IsLoading
  isInitialLoading: IsInitialLoading
  isSuccess: IsSuccess
}

type SnapshotPublicationInfoQueryOptions = UseQueryOptions<
  SnapshotPublicationInfoDto,
  Error,
  SnapshotPublicationInfo
>

type GetSnapshotPublicationInfoQueryOptions = (snapshotKey: SnapshotKey) => SnapshotPublicationInfoQueryOptions

type SnapshotPublicationInfosQueryState = Readonly<{
  /** The details of the snapshots that have arrived. */
  snapshotPublicationInfos: ReadonlyMap<SnapshotKey, SnapshotPublicationInfo>
  isInitialLoading: IsInitialLoading
}>

export function useSnapshotPublicationInfo(options: {
  snapshotKey: SnapshotKey
  enabled?: boolean
}): SnapshotPublicationInfoQueryState {
  const getQueryOptions = useSnapshotPublicationInfoQueryOptions()
  const queryOptions = getQueryOptions(options.snapshotKey)
  const {
    data,
    isLoading,
    isInitialLoading,
    isSuccess,
  } = useQuery({ ...queryOptions, enabled: queryOptions.enabled && (options.enabled ?? true) })

  return {
    snapshotPublicationInfo: data ?? EMPTY_SNAPSHOT_PUBLICATION_INFO,
    isLoading: isLoading,
    isInitialLoading: isInitialLoading,
    isSuccess: isSuccess,
  }
}

/** Reads the details of several snapshots of the open workspace, one request per snapshot. */
export function useSnapshotPublicationInfos(
  snapshotKeys: ReadonlyArray<SnapshotKey>,
): SnapshotPublicationInfosQueryState {
  const getQueryOptions = useSnapshotPublicationInfoQueryOptions()
  const results = useQueries({ queries: snapshotKeys.map(snapshotKey => getQueryOptions(snapshotKey)) })

  // useQueries returns a new array on every render, so the map is built again only when a snapshot or its details
  // change; a version name holds no comma
  const snapshotKeysKey = snapshotKeys.join()
  const detailsUpdatedAt = results.map(({ dataUpdatedAt }) => dataUpdatedAt).join()
  const snapshotPublicationInfos = useMemo(
    () => {
      const infos = new Map<SnapshotKey, SnapshotPublicationInfo>()
      results.forEach(({ data }, index) => {
        if (data) {
          infos.set(snapshotKeys[index], data)
        }
      })
      return infos
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [snapshotKeysKey, detailsUpdatedAt],
  )

  return {
    snapshotPublicationInfos: snapshotPublicationInfos,
    isInitialLoading: results.some(({ isInitialLoading }) => isInitialLoading),
  }
}

export function useInvalidateSnapshotPublicationInfo(): InvalidateQuery<Partial<{
  snapshotPublicationName: string
}>> {
  const { namespaceKey } = useParams()
  const client = useQueryClient()

  return ({ snapshotPublicationName }) => client.invalidateQueries({
    queryKey: [SNAPSHOT_PUBLICATION_INFO_QUERY_KEY, namespaceKey, snapshotPublicationName],
    refetchType: 'all',
  })
}

function useSnapshotPublicationInfoQueryOptions(): GetSnapshotPublicationInfoQueryOptions {
  const { agentId, namespaceKey } = useParams()
  const workspaceKey = useSearchParam(WORKSPACE_SEARCH_PARAM)
  const prefix = useGetAgentPrefix()

  return snapshotKey => ({
    queryKey: [SNAPSHOT_PUBLICATION_INFO_QUERY_KEY, namespaceKey, snapshotKey, agentId, workspaceKey],
    // The backend reads no promote flag on this request
    queryFn: () => getSnapshotPublicationInfo(agentId!, namespaceKey!, workspaceKey!, snapshotKey, false, prefix),
    enabled: !!agentId && !!namespaceKey && !!workspaceKey && !!snapshotKey,
    select: toSnapshotPublicationInfo,
  })
}
