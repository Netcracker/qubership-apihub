import { useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { Package } from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { PACKAGE_VERSIONS_QUERY_KEY } from '@netcracker/qubership-apihub-ui-shared/hooks/versions/usePackageVersions'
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
// requires the toast to never switch the user's context (GF-011, Flow 3). Fresh content loads when the user
// navigates by the toast link: the stale cached query refetches on mount.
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
// refetches of the package object do not reconnect the stream.
// The tab-visibility pause (close the stream while the tab is hidden) is temporarily disabled for testing,
// see the TODO in the hook body.
// The dedup tracker survives package switches, so already shown events are not repeated.
export function usePackageEvents(packageKey: Key | undefined, packageObject: Package | null): void {
  const queryClient = useQueryClient()
  const showNotification = useShowNotification()
  const trackerRef = useRef(new PublicationEventTracker())
  const showNotificationRef = useRef(showNotification)
  showNotificationRef.current = showNotification
  // TODO: the tab-visibility pause is temporarily disabled for testing — the stream must stay connected in a
  // background tab so the reconnect/notification behaviour there can be verified. Restore together with the
  // visibilitychange listener below.
  const isTabVisible = true
  // const [isTabVisible, setIsTabVisible] = useState(() => document.visibilityState === 'visible')

  // useEffect(() => {
  //   const onVisibilityChange = (): void => {
  //     setIsTabVisible(document.visibilityState === 'visible')
  //   }
  //   document.addEventListener('visibilitychange', onVisibilityChange)
  //   return () => document.removeEventListener('visibilitychange', onVisibilityChange)
  // }, [])

  const packageName = packageObject?.name
  const packageKind = packageObject?.kind

  useEffect(() => {
    if (!packageKey || !packageName || !packageKind || !isTabVisible) {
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
      showNotificationRef.current(createPublicationNotification(event, packageInfo))
      void queryClient.invalidateQueries({
        predicate: (query) =>
          typeof query.queryKey[0] === 'string' &&
          PUBLICATION_INVALIDATION_QUERY_KEYS.includes(query.queryKey[0]),
      })
    })

    return () => connection.close()
  }, [packageKey, packageName, packageKind, queryClient, isTabVisible])
}
