import { useServices } from '../../../useServices'
import { useSnapshotPublications } from '../../ServicesPageProvider/CreateSnapshotStateProvider'
import { useSnapshotPublicationDetails } from '../useAllPublicationDetails'
import { hasPromotableService } from './snapshotPublications'

export function useHasPromotableServices(): boolean {
  const { snapshotPublications } = useSnapshotPublications()
  const allPublishDetails = useSnapshotPublicationDetails(snapshotPublications)
  const [{ services }] = useServices()

  return hasPromotableService(snapshotPublications, allPublishDetails, services)
}
