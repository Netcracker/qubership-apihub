import { generatePath } from 'react-router'

import { CatalogItemKinds } from '@portal/entities/libraries'
import {
  type CatalogActivityItemDto,
  LIBRARY_ACTIVITY_EVENT_TYPES,
  type LibraryActivityItemDto,
} from '@portal/entities/libraryActivities'
import {
  type ActivityMessage,
  asActivityText,
  EMPTY_ACTIVITY_MESSAGE,
  LINK_PLACEHOLDER,
} from '@portal/utils/activities'
import { LIBRARY_PAGE_PATH_PATTERN } from '../../../../routes'
import { getLibraryVersionPath } from './libraryVersion'

export function isKnownLibraryActivity(activity: CatalogActivityItemDto): activity is LibraryActivityItemDto {
  return activity.kind === CatalogItemKinds.LIBRARY &&
    LIBRARY_ACTIVITY_EVENT_TYPES.some(type => type === activity.eventType)
}

export function getLibraryActivityMessage(activity: CatalogActivityItemDto): ActivityMessage {
  if (!isKnownLibraryActivity(activity)) {
    return EMPTY_ACTIVITY_MESSAGE
  }
  const libraryLink = {
    path: generatePath(LIBRARY_PAGE_PATH_PATTERN, { libraryId: activity.catalogItemId }),
    displayName: activity.catalogItemName,
  }
  switch (activity.eventType) {
    case 'create_library':
      return { messageTemplate: `Created library ${LINK_PLACEHOLDER}`, links: [libraryLink] }
    case 'delete_library':
      return { messageTemplate: `Deleted library ${asActivityText(activity.catalogItemName)}` }
    case 'patch_library_meta':
      return {
        messageTemplate: `Changed library ${LINK_PLACEHOLDER}: ${
          asActivityText(activity.params.libraryMeta.join(', '))
        }`,
        links: [libraryLink],
      }
    case 'import_version': {
      const { version, status, previousVersion } = activity.params
      return {
        messageTemplate: `Published version ${LINK_PLACEHOLDER} (${status})${
          previousVersion ? `, compared with ${asActivityText(previousVersion)}` : ''
        }`,
        links: [{ path: getLibraryVersionPath(activity.catalogItemId, version), displayName: version }],
      }
    }
    case 'patch_version_meta':
      return {
        messageTemplate: `Changed version ${LINK_PLACEHOLDER}: ${
          asActivityText(activity.params.versionMeta.join(', '))
        }`,
        links: [{
          path: getLibraryVersionPath(activity.catalogItemId, activity.params.version),
          displayName: activity.params.version,
        }],
      }
    case 'delete_version':
      return {
        messageTemplate: `Deleted version ${asActivityText(activity.params.version)} (${activity.params.status})`,
      }
    case 'grant_role':
    case 'delete_role':
    case 'update_role':
      return getCatalogRoleMessage(activity)
    default:
      activity satisfies never
      return EMPTY_ACTIVITY_MESSAGE
  }
}
export function getCatalogRoleMessage(
  activity: Pick<
    Extract<LibraryActivityItemDto, { eventType: 'grant_role' | 'delete_role' | 'update_role' }>,
    'eventType' | 'params'
  >,
): ActivityMessage {
  const memberName = asActivityText(activity.params.memberName)
  if ('action' in activity.params) {
    const role = asActivityText(activity.params.role)
    return {
      messageTemplate: activity.params.action === 'add'
        ? `Granted ${role} to ${memberName}`
        : `Removed ${role} from ${memberName}`,
    }
  }
  const names = asActivityText((activity.params.roles ?? []).map(role => role.role).join(', '))
  switch (activity.eventType) {
    case 'grant_role':
      return { messageTemplate: `Granted ${names} to ${memberName}` }
    case 'delete_role':
      return { messageTemplate: `Removed ${names} from ${memberName}` }
    case 'update_role':
      return { messageTemplate: `Changed the roles of ${memberName} to ${names}` }
  }
}
