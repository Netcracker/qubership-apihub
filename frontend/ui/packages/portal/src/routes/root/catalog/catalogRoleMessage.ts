import type { LibraryActivityItemDto } from '@portal/entities/libraryActivities'
import { type ActivityMessage, asActivityText } from '@portal/utils/activities'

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
