import { useMemo } from 'react'

import type { IsLoading } from '@netcracker/qubership-apihub-ui-shared/utils/aliases'

import { useServices } from '../../../useServices'
import { useSnapshotPublicationInfos } from '../../../useSnapshotPublicationInfo'
import { useSnapshotPublications } from '../../ServicesPageProvider/ServicesPublicationOptionsProvider'
import { useSnapshotPublicationDetails } from '../useAllPublicationDetails'
import { getServicesToPromote, getSnapshotsWithDetails, type ServiceToPromote } from './servicesToPromote'

type ServicesToPromoteState = Readonly<{
  servicesToPromote: ReadonlyArray<ServiceToPromote>
  isLoading: IsLoading
}>

export function useServicesToPromote(): ServicesToPromoteState {
  const [{ services }, areServicesLoading] = useServices({ onlyWithSpecs: true })
  const { snapshotPublications } = useSnapshotPublications()
  const allPublishDetails = useSnapshotPublicationDetails(snapshotPublications)
  const { snapshotPublicationInfos, isInitialLoading } = useSnapshotPublicationInfos(
    getSnapshotsWithDetails(snapshotPublications, allPublishDetails).map(({ name }) => name),
  )
  const servicesToPromote = useMemo(
    () => getServicesToPromote({ services, snapshotPublications, allPublishDetails, snapshotPublicationInfos }),
    [allPublishDetails, services, snapshotPublicationInfos, snapshotPublications],
  )

  return {
    servicesToPromote: servicesToPromote,
    isLoading: areServicesLoading || isInitialLoading,
  }
}
