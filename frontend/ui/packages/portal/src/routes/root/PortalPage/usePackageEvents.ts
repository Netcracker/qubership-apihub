import { useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { Package } from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { PACKAGE_VERSIONS_QUERY_KEY } from '@netcracker/qubership-apihub-ui-shared/hooks/versions/usePackageVersions'
import { PACKAGE_VERSION_CONTENT_QUERY_KEY } from '@netcracker/qubership-apihub-ui-shared/hooks/package-version-content/usePackageVersionContent'
import { connectPackageEvents } from '../../../api/packageEvents'
import type { PackageEventsConnection } from '../../../api/packageEvents'
import { PublicationEventTracker, parsePackageEvent } from '../BasePage/packageEvents'
import { createPublicationNotification } from '../BasePage/publicationMessages'
import { useShowNotification } from '../BasePage/Notification'
import { ACTIVITY_HISTORY_QUERY_KEY, PACKAGE_ACTIVITY_HISTORY_QUERY_KEY } from '../useActivityHistory'
import { REVISIONS_QUERY_KEY } from './VersionPage/usePagedRevisions'

// Query keys refreshed when a package publication event arrives.
// The package version content key is intentionally excluded: refetching it would silently move every page that
// derives its revision from the content (useVersionWithRevision) to the newly published revision, while the design
// requires the toast to never switch the user's context (GF-011, Flow 3). Queries refetch with 'all' because the
// Revisions tab and other consumers can be unmounted (the app sets refetchOnMount: false), so an 'active'-only
// refetch would leave their cache stale. Fresh content of the target version is invalidated separately, when the
// user clicks a link in the toast (see onLinkClick below): that is the moment the navigation makes the refetch safe.
const PUBLICATION_INVALIDATION_QUERY_KEYS = [
  PACKAGE_VERSIONS_QUERY_KEY,
  REVISIONS_QUERY_KEY,
  PACKAGE_ACTIVITY_HISTORY_QUERY_KEY,
  ACTIVITY_HISTORY_QUERY_KEY,
]

type PackageInfo = Pick<Package, 'key' | 'name' | 'kind'>

// Keeps one publication events stream per package route.
// The stream starts when the package object is loaded and is closed only when the package key or its displayed
// name/kind changes or the route unmounts. The effect takes the name and kind as primitives, so background
// refetches of the package object do not reconnect the stream. The stream stays connected in a hidden tab:
// with HTTP/2 it does not consume one of the six connections per origin, and events published while the tab
// is hidden are shown when it becomes visible again.
// The dedup tracker survives package switches, so already shown events are not repeated.
export function usePackageEvents(packageKey: Key | undefined, packageObject: Package | null): void {
  const queryClient = useQueryClient()
  const showNotification = useShowNotification()
  const trackerRef = useRef(new PublicationEventTracker())
  const showNotificationRef = useRef(showNotification)
  showNotificationRef.current = showNotification

  const packageName = packageObject?.name
  const packageKind = packageObject?.kind

  useEffect(() => {
    if (!packageKey || !packageName || !packageKind) {
      return
    }
    const packageInfo: PackageInfo = { key: packageKey, name: packageName, kind: packageKind }
    const tracker = trackerRef.current

    const connection: PackageEventsConnection = connectPackageEvents(packageKey, (frame) => {
      const event = parsePackageEvent(packageKey, frame)
      if (!event || tracker.has(event)) {
        return
      }
      tracker.add(event)
      showNotificationRef.current({
        ...createPublicationNotification(event, packageInfo),
        onLinkClick: () => {
          // The click navigates to the published version/revision, so the cached content of that version is
          // stale now: invalidate it for every consumer, mounted or not.
          void queryClient.invalidateQueries({
            queryKey: [PACKAGE_VERSION_CONTENT_QUERY_KEY, packageKey, event.version],
            refetchType: 'all',
          })
        },
      })
      void queryClient.invalidateQueries({
        predicate: (query) =>
          typeof query.queryKey[0] === 'string' &&
          PUBLICATION_INVALIDATION_QUERY_KEYS.includes(query.queryKey[0]),
        refetchType: 'all',
      })
    })

    return () => connection.close()
  }, [packageKey, packageName, packageKind, queryClient])
}
