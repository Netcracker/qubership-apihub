import type { Package } from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import { SUMMARY_ROUTE } from '../../../routes'
import type { PackagePublicationEvent } from './packageEvents'
import type { QueuedNotification } from './notificationsQueue'
import { LINK_PLACEHOLDER } from '@portal/utils/activityMessages'

export function createPublicationNotification(
  event: PackagePublicationEvent,
  packageObject: Pick<Package, 'key' | 'name' | 'kind'>,
): QueuedNotification {
  // The package name goes into a {link} template raw: strip placeholder occurrences so a name like
  // "Catalog {link} API" cannot break the template-to-links matching at render time.
  const packageName = sanitizeTemplateText(packageObject.name)
  if (event.type === 'new-version') {
    return {
      id: event.id,
      severity: 'info',
      persistent: true,
      title: 'New version published',
      messageTemplate: `Published ${LINK_PLACEHOLDER} version in ${event.status} status in the ${packageName} ${packageObject.kind}`,
      links: [getVersionLink(packageObject.key, event.version, event.version)],
    }
  }

  return {
    id: event.id,
    severity: 'info',
    persistent: true,
    title: 'New revision published',
    messageTemplate: `Published ${LINK_PLACEHOLDER} revision of ${LINK_PLACEHOLDER} version in ${event.status} status in the ${packageName} ${packageObject.kind}`,
    links: [
      getRevisionLink(packageObject.key, event.version, event.revision),
      getVersionLink(packageObject.key, event.version, event.version),
    ],
  }
}

function sanitizeTemplateText(value: string): string {
  return value.split(LINK_PLACEHOLDER).join('')
}

function getVersionLink(
  packageKey: Package['key'],
  version: string,
  displayName: string,
): { path: string; displayName: string } {
  return {
    path: `${getPackagePath(packageKey)}/${encodeURIComponent(version)}/${SUMMARY_ROUTE}`,
    displayName: displayName,
  }
}

function getRevisionLink(
  packageKey: Package['key'],
  version: string,
  revision: number,
): { path: string; displayName: string } {
  return {
    path: `${getPackagePath(packageKey)}/${encodeURIComponent(`${version}@${revision}`)}/${SUMMARY_ROUTE}`,
    displayName: `@${revision}`,
  }
}

function getPackagePath(packageKey: Package['key']): string {
  return `/portal/packages/${encodeURIComponent(packageKey)}`
}
