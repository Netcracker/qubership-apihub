import { CatalogItemKinds } from '@portal/entities/libraries'
import {
  type CatalogActivityItemDto,
  DASHBOARD_ACTIVITY_EVENT_TYPES,
  type DashboardActivityItemDto,
} from '@portal/entities/libraryActivities'
import {
  type ActivityMessage,
  asActivityText,
  EMPTY_ACTIVITY_MESSAGE,
  LINK_PLACEHOLDER,
} from '@portal/utils/activities'

import { getCatalogRoleMessage } from '../catalog/catalogRoleMessage'
import { getDashboardPath } from './dashboardPaths'

export function isKnownDashboardActivity(item: CatalogActivityItemDto): item is DashboardActivityItemDto {
  return item.kind === CatalogItemKinds.DASHBOARD &&
    DASHBOARD_ACTIVITY_EVENT_TYPES.some(type => type === item.eventType) &&
    (item.eventType === 'create_dashboard' || item.eventType === 'delete_dashboard' || !!item.params)
}

export function getDashboardActivityMessage(activity: CatalogActivityItemDto): ActivityMessage {
  if (!isKnownDashboardActivity(activity)) {
    return EMPTY_ACTIVITY_MESSAGE
  }
  const { catalogItemId, catalogItemName } = activity
  const link = { path: getDashboardPath(catalogItemId), displayName: catalogItemName }
  switch (activity.eventType) {
    case 'create_dashboard':
      return { messageTemplate: `Created Library Dashboard ${LINK_PLACEHOLDER}`, links: [link] }
    case 'delete_dashboard':
      return { messageTemplate: `Deleted Library Dashboard ${asActivityText(catalogItemName)}` }
    case 'patch_dashboard_meta':
      if (!Array.isArray(activity.params.dashboardMeta)) {
        return EMPTY_ACTIVITY_MESSAGE
      }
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
        messageTemplate: `${action} revision ${LINK_PLACEHOLDER} (${asActivityText(status)})${
          previous ? `, compared with ${asActivityText(previous)}` : ''
        }`,
        links: [{ path: getDashboardPath(catalogItemId, version), displayName: version }],
      }
    }
    case 'delete_version':
      return {
        messageTemplate: `Deleted revision ${asActivityText(activity.params.version)} (${
          asActivityText(activity.params.status)
        })`,
      }
    case 'grant_role':
    case 'update_role':
    case 'delete_role':
      return getCatalogRoleMessage(activity)
    default:
      activity satisfies never
      return EMPTY_ACTIVITY_MESSAGE
  }
}
