import type { CatalogActivityItemDto, DashboardActivityItemDto } from '@portal/entities/libraryActivities'
import {
  type ActivityMessage,
  asActivityText,
  EMPTY_ACTIVITY_MESSAGE,
  LINK_PLACEHOLDER,
} from '@portal/utils/activities'
import { getCatalogRoleMessage } from '../LibraryPage/LibraryVersionPage/libraryActivityMessages'
import { getDashboardPath } from './dashboardPaths'

export function getDashboardActivityMessage(item: CatalogActivityItemDto): ActivityMessage {
  if (item.kind !== 'dashboard') {
    return EMPTY_ACTIVITY_MESSAGE
  }
  const activity = item as DashboardActivityItemDto
  const link = { path: getDashboardPath(item.catalogItemId), displayName: item.catalogItemName }
  switch (activity.eventType) {
    case 'create_dashboard':
      return { messageTemplate: `Created Library Dashboard ${LINK_PLACEHOLDER}`, links: [link] }
    case 'delete_dashboard':
      return { messageTemplate: `Deleted Library Dashboard ${asActivityText(item.catalogItemName)}` }
    case 'patch_dashboard_meta':
      return {
        messageTemplate: `Changed Library Dashboard ${LINK_PLACEHOLDER}: ${
          asActivityText(activity.params.dashboardMeta.join(', '))
        }`,
        links: [link],
      }
    case 'publish_dashboard':
    case 'patch_version_meta': {
      const { version, status } = activity.params
      const previous = activity.eventType === 'publish_dashboard' ? activity.params.previousVersion : undefined
      const action = activity.eventType === 'publish_dashboard' ? 'Published' : 'Changed'
      return {
        messageTemplate: `${action} revision ${LINK_PLACEHOLDER} (${status})${
          previous ? `, compared with ${asActivityText(previous)}` : ''
        }`,
        links: [{ path: getDashboardPath(item.catalogItemId, version), displayName: version }],
      }
    }
    case 'delete_version':
      return {
        messageTemplate: `Deleted revision ${asActivityText(activity.params.version)} (${activity.params.status})`,
      }
    case 'grant_role':
    case 'update_role':
    case 'delete_role':
      return getCatalogRoleMessage(activity)
    default:
      return EMPTY_ACTIVITY_MESSAGE
  }
}
