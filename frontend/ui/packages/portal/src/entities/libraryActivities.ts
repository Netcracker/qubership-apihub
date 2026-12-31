import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import type { Principal } from '@netcracker/qubership-apihub-ui-shared/entities/principals'
import type { VersionStatus } from '@netcracker/qubership-apihub-ui-shared/entities/version-status'

import type { CatalogItemKind } from './libraries'

export const LIBRARY_ACTIVITY_TYPES = {
  'library_management': 'Library management',
  'new_version': 'New version',
  'library_version': 'Library version',
  'library_members': 'Library members',
} as const

export type LibraryActivityType = keyof typeof LIBRARY_ACTIVITY_TYPES

type LibraryActivityMemberParams = Readonly<{
  memberId: Key
  memberName: string
  roles: ReadonlyArray<Readonly<{ roleId: Key; role: string }>>
}>

type LibraryActivityRoleUpdateParams = Readonly<{
  memberId: Key
  memberName: string
  roleId: Key
  role: string
  action: 'add' | 'remove'
}>

type LibraryActivityParams = {
  create_library: undefined
  delete_library: undefined
  patch_library_meta: Readonly<{
    libraryMeta: readonly string[]
    oldName?: string
    newName?: string
    oldDescription?: string
    newDescription?: string
    oldDefaultRole?: string
    newDefaultRole?: string
  }>
  import_version: Readonly<{ version: string; status: VersionStatus; previousVersion?: string }>
  patch_version_meta: Readonly<{
    version: string
    versionMeta: readonly string[]
    oldStatus?: VersionStatus
    newStatus?: VersionStatus
    oldVersionLabels?: readonly string[]
    newVersionLabels?: readonly string[]
  }>
  delete_version: Readonly<{ version: string; status: VersionStatus }>
  grant_role: LibraryActivityMemberParams
  update_role: LibraryActivityRoleUpdateParams | LibraryActivityMemberParams
  delete_role: LibraryActivityMemberParams
}

type DashboardActivityParams =
  & Pick<LibraryActivityParams, 'grant_role' | 'delete_role' | 'update_role' | 'delete_version'>
  & {
    create_dashboard: undefined
    delete_dashboard: undefined
    patch_dashboard_meta: { dashboardMeta: readonly string[] }
    publish_dashboard: LibraryActivityParams['import_version']
    patch_version_meta: LibraryActivityParams['delete_version']
  }

export type DashboardActivityEventType = keyof DashboardActivityParams

const KNOWN_DASHBOARD_ACTIVITY_EVENT_TYPES: Record<DashboardActivityEventType, true> = {
  'create_dashboard': true,
  'delete_dashboard': true,
  'patch_dashboard_meta': true,
  'publish_dashboard': true,
  'patch_version_meta': true,
  'delete_version': true,
  'grant_role': true,
  'update_role': true,
  'delete_role': true,
}

export const DASHBOARD_ACTIVITY_EVENT_TYPES = Object.keys(
  KNOWN_DASHBOARD_ACTIVITY_EVENT_TYPES,
) as ReadonlyArray<DashboardActivityEventType>

export type DashboardActivityItemDto = {
  [Event in DashboardActivityEventType]:
    & LibraryActivityItemBaseDto
    & {
      kind: 'dashboard'
      eventType: Event
    }
    & (DashboardActivityParams[Event] extends undefined ? Readonly<{ params?: undefined }>
      : Readonly<{ params: DashboardActivityParams[Event] }>)
}[DashboardActivityEventType]

export type LibraryActivityEventType = keyof LibraryActivityParams

// A Record keeps this list complete: the type check fails when an event type is added without it.
const KNOWN_LIBRARY_ACTIVITY_EVENT_TYPES: Record<LibraryActivityEventType, true> = {
  'create_library': true,
  'delete_library': true,
  'patch_library_meta': true,
  'import_version': true,
  'patch_version_meta': true,
  'delete_version': true,
  'grant_role': true,
  'update_role': true,
  'delete_role': true,
}

export const LIBRARY_ACTIVITY_EVENT_TYPES = Object.keys(
  KNOWN_LIBRARY_ACTIVITY_EVENT_TYPES,
) as ReadonlyArray<LibraryActivityEventType>

// API key names are optional in library activity, unlike the shared Principal token variant.
type LibraryActivityPrincipalDto =
  & Omit<Extract<Principal, { type: 'user' }>, 'type'>
  & Readonly<{ type: 'user' | 'apiKey' }>

type LibraryActivityItemBaseDto = Readonly<{
  date: string
  principal: LibraryActivityPrincipalDto
  catalogItemId: Key
  catalogItemName: string
  kind: CatalogItemKind
}>

export type CatalogActivityItemDto =
  & LibraryActivityItemBaseDto
  & Readonly<{
    eventType: string
    params?: Readonly<Record<string, unknown>>
  }>

export type CatalogActivityHistoryDto = Readonly<{ events: readonly CatalogActivityItemDto[] }>

export type LibraryActivityItemDto = {
  [Event in LibraryActivityEventType]:
    & LibraryActivityItemBaseDto
    & Readonly<{ kind: 'library'; eventType: Event }>
    & (LibraryActivityParams[Event] extends undefined ? Readonly<{ params?: undefined }>
      : Readonly<{ params: LibraryActivityParams[Event] }>)
}[LibraryActivityEventType]
