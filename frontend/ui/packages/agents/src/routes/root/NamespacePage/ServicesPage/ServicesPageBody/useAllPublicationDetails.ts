import { useQuery } from '@tanstack/react-query'
import type { SnapshotPublication } from '../ServicesPageProvider/CreateSnapshotStateProvider'
import type { PromotedVersion } from '../ServicesPageProvider/PromoteVersionStateProvider'
import { useSnapshots } from '../../useSnapshots'
import { isNotEmpty } from '@netcracker/qubership-apihub-ui-shared/utils/arrays'
import {
  EMPTY_ALL_PUBLISH_DETAILS,
  getPublishDetails,
} from '@agents/entities/publish-details'
import type { PublishKey } from '@agents/entities/keys'
import {
  type PublishDetails,
  type PublishDetailsDto,
  RUNNING_PUBLISH_STATUS,
} from '@netcracker/qubership-apihub-ui-shared/utils/packages-builder'
import { STATUS_REFETCH_INTERVAL } from '@netcracker/qubership-apihub-ui-shared/utils/requests'
import { FINAL_PUBLISH_STATUSES, getCombinedPublishStatus, getPublishIds } from './publications'

const ALL_PUBLISH_DETAILS_QUERY_KEY = 'all-publish-details-query-key'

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
  const [snapshots] = useSnapshots()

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
    // The package key is empty while the list of snapshots loads, and stays empty after a failed request for it
    enabled: isNotEmpty(publishIds) && snapshots.packageKey !== '',
  })

  return data ?? EMPTY_ALL_PUBLISH_DETAILS
}
