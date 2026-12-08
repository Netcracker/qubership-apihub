import { useQuery } from '@tanstack/react-query'
import type { PromotedVersion, SnapshotPublication } from '../ServicesPageProvider/ServicesPublicationOptionsProvider'
import { useSnapshots } from '../../useSnapshots'
import { isEmpty, isNotEmpty } from '@netcracker/qubership-apihub-ui-shared/utils/arrays'
import {
  EMPTY_ALL_PUBLISH_DETAILS,
  getPublishDetails,
} from '@agents/entities/publish-details'
import type { PublishConfig } from '@agents/entities/publish-config'
import type { PublishKey } from '@agents/entities/keys'
import {
  COMPLETE_PUBLISH_STATUS,
  ERROR_PUBLISH_STATUS,
  NONE_PUBLISH_STATUS,
  type PublishDetails,
  type PublishDetailsDto,
  type PublishStatus,
  RUNNING_PUBLISH_STATUS,
} from '@netcracker/qubership-apihub-ui-shared/utils/packages-builder'
import { STATUS_REFETCH_INTERVAL } from '@netcracker/qubership-apihub-ui-shared/utils/requests'

const ALL_PUBLISH_DETAILS_QUERY_KEY = 'all-publish-details-query-key'
const FINAL_PUBLISH_STATUSES: PublishStatus[] = [COMPLETE_PUBLISH_STATUS, ERROR_PUBLISH_STATUS]

/**
 * The publications of the snapshots created on Create Snapshot, polled together until each one is final. `onFinal`
 * runs when the poll ends; React Query calls it for each observer that passes it.
 */
export function useSnapshotPublicationDetails(
  snapshotPublications: ReadonlyArray<SnapshotPublication>,
  onFinal?: (allPublishDetails: ReadonlyArray<PublishDetails>) => void,
): ReadonlyArray<PublishDetails> {
  return useAllPublicationDetailsQuery(snapshotPublications.flatMap(({ config }) => getPublishIds(config)), onFinal)
}

/**
 * The publications of the versions promoted on Promote Version, polled together until each one is final, as
 * `useSnapshotPublicationDetails` polls the snapshots.
 */
export function usePromotedVersionPublicationDetails(
  promotedVersions: ReadonlyArray<PromotedVersion>,
  onFinal?: (allPublishDetails: ReadonlyArray<PublishDetails>) => void,
): ReadonlyArray<PublishDetails> {
  return useAllPublicationDetailsQuery(
    promotedVersions.flatMap(({ configs }) => configs.flatMap(config => getPublishIds(config))),
    onFinal,
  )
}

function useAllPublicationDetailsQuery(
  publishIds: ReadonlyArray<PublishKey>,
  onFinal?: (allPublishDetails: ReadonlyArray<PublishDetails>) => void,
): PublishDetails[] {
  const [snapshots, isLoading] = useSnapshots()

  const { data } = useQuery<PublishDetailsDto[], Error, PublishDetails[]>({
    queryKey: [ALL_PUBLISH_DETAILS_QUERY_KEY, snapshots.packageKey, publishIds],
    queryFn: () => getPublishDetails(snapshots.packageKey, [...publishIds]),
    // The agents-backend registers the publications after it returns the config, so a response can miss
    // some of them, or be empty when the backend finds none. Polling continues until each one is final.
    refetchInterval: data => {
      const finalCount = data?.filter(({ status }) => FINAL_PUBLISH_STATUSES.includes(status)).length ?? 0
      return finalCount < publishIds.length ? STATUS_REFETCH_INTERVAL : false
    },
    // The key grows with each run, so the statuses already polled stay on screen until the first answer for the
    // longer list; a publish id that they lack still counts as running
    keepPreviousData: true,
    onSuccess: allPublishDetails => {
      if (getCombinedPublishStatus(allPublishDetails, publishIds) !== RUNNING_PUBLISH_STATUS) {
        onFinal?.(allPublishDetails)
      }
    },
    enabled: isNotEmpty(publishIds) && !isLoading,
  })

  return data ?? EMPTY_ALL_PUBLISH_DETAILS
}

export function getPublishIds(config: PublishConfig | undefined): PublishKey[] {
  if (!config) {
    return []
  }

  const publishIds = config.serviceConfigs.map(({ publishId }) => publishId)
  const snapshotPublishId = config.snapshotConfig?.publishId

  return snapshotPublishId ? [...publishIds, snapshotPublishId] : publishIds
}

/**
 * The status of the publications of a config: `none` without a publication, `complete` when every publication
 * completed, `error` when every one ended and one failed, and `running` otherwise. A publication that the response
 * lacks counts as `none`, so a started config is `running` before its first status arrives.
 */
export function getCombinedPublishStatus(
  allPublishDetails: ReadonlyArray<PublishDetails>,
  publishIds: ReadonlyArray<PublishKey>,
): PublishStatus {
  if (isEmpty(publishIds)) {
    return NONE_PUBLISH_STATUS
  }
  const statuses = publishIds.map(publishId =>
    allPublishDetails.find(details => details.publishId === publishId)?.status ?? NONE_PUBLISH_STATUS,
  )
  if (statuses.every(status => status === COMPLETE_PUBLISH_STATUS)) {
    return COMPLETE_PUBLISH_STATUS
  }
  if (statuses.every(status => FINAL_PUBLISH_STATUSES.includes(status))) {
    return ERROR_PUBLISH_STATUS
  }
  return RUNNING_PUBLISH_STATUS
}
