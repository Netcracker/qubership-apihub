import { useEffect, useMemo, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { Package } from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { connectPackageEvents } from '../../../api/packageEvents'
import type { PackageEventsConnection } from '../../../api/packageEvents'
import { PublicationEventTracker, parsePackageEvent } from '../BasePage/packageEvents'
import { createPublicationNotification } from '../BasePage/publicationMessages'
import { useShowNotification } from '../BasePage/Notification'

// Query keys refreshed when a package publication event arrives.
// Some owners keep these constants private, so the first key segments are matched by predicate.
// The package version content key is intentionally excluded: refetching it would silently move every page that
// derives its revision from the content (useVersionWithRevision) to the newly published revision, while the design
// requires the toast to never switch the user's context (GF-011, Flow 3). Fresh content loads when the user
// navigates by the toast link: the stale cached query refetches on mount.
const PUBLICATION_INVALIDATION_QUERY_KEYS = [
  'package-versions-query-key',
  'revisions-query-key',
  'package-activity-history-query-key',
  'activity-history-query-key',
]

type PackageInfo = Pick<Package, 'key' | 'name' | 'kind'>

// Keeps one publication events stream per package route.
// The stream starts when the package object is loaded and is closed only when the package key (or its displayed
// name/kind) changes or the route unmounts. The memo keeps the effect identity stable across package refetches, so
// background refetches do not reconnect the stream.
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
  const packageInfoCacheRef = useRef<(PackageInfo & { info: PackageInfo }) | null>(null)
  const packageInfo = useMemo<PackageInfo | null>(() => {
    if (!packageObject) {
      return null
    }
    const { key, name, kind } = packageObject
    const cached = packageInfoCacheRef.current
    if (cached && cached.key === key && cached.name === name && cached.kind === kind) {
      return cached.info
    }
    const info: PackageInfo = { key: key, name: name, kind: kind }
    packageInfoCacheRef.current = { ...info, info: info }
    return info
  }, [packageObject])

  // useEffect(() => {
  //   const onVisibilityChange = (): void => {
  //     setIsTabVisible(document.visibilityState === 'visible')
  //   }
  //   document.addEventListener('visibilitychange', onVisibilityChange)
  //   return () => document.removeEventListener('visibilitychange', onVisibilityChange)
  // }, [])

  useEffect(() => {
    if (!packageKey || !packageInfo || !isTabVisible) {
      return
    }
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
  }, [packageKey, packageInfo, queryClient, isTabVisible])
}
