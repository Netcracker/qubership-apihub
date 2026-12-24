import type { ActivityEventType, EventType } from './activity-enums'
import type { PackageKind } from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import type { VersionStatus } from '@netcracker/qubership-apihub-ui-shared/entities/version-status'
import type { Principal } from '@netcracker/qubership-apihub-ui-shared/entities/principals'
import type { ApiType } from '@netcracker/qubership-apihub-ui-shared/entities/api-types'
import type { ShareabilityStatus } from '@netcracker/qubership-apihub-api-processor'

type Version = string

export const VERSION_META_STATUS = 'status'
export const VERSION_META_LABELS = 'versionLabels'

export type VersionMetaField = typeof VERSION_META_STATUS | typeof VERSION_META_LABELS

// The backend returns the field name alone when the stored event lacks either value.
export type VersionMetaChange = VersionMetaField | `${VersionMetaField} from ${string} to ${string}`

type PackageMeta = Array<'name' | 'description' | 'serviceName' | 'defaultRole'>

type ActivityKind = PackageKind

export const GROUP_PARAMETER_NAME = 'name'
export const GROUP_PARAMETER_DESCRIPTION = 'description'
export const GROUP_PARAMETER_TEMPLATE = 'template'
export const GROUP_PARAMETER_OPERATIONS = 'operations'

export type GroupParameter =
  | typeof GROUP_PARAMETER_NAME
  | typeof GROUP_PARAMETER_DESCRIPTION
  | typeof GROUP_PARAMETER_TEMPLATE
  | typeof GROUP_PARAMETER_OPERATIONS

type GroupParameters = Array<GroupParameter>

export type Role = {
  roleId: string
  role: string
}

export type GrantOrDeleteRoleEventDetails = {
  memberId: string
  memberName: string
  roles: Role[]
}

export type UpdateRoleEventDetails = {
  memberId: string
  memberName: string
}

export type PublishOrDeleteVersionEventDetails = {
  version: Version
  status: VersionStatus
}

export type PublishNewRevisionEventDetails = {
  version: Version
  status: VersionStatus
  notLatestRevision?: boolean
}

export type PatchVersionMetaEventDetails = {
  version: Version
  versionMeta: VersionMetaChange[]
}

export type PatchPackageMetaEventDetails = {
  packageMeta: PackageMeta
}

export type CreateOrDeleteManualGroupEventDetails = {
  version: Version
  groupName: string
  notLatestRevision?: boolean
  apiType: ApiType
}

export type UpdateOperationsGroupParametersEventDetails = {
  version: Version
  groupName: string
  groupParameters: GroupParameters
  notLatestRevision?: boolean
  isPrefixGroup: boolean
  apiType: ApiType
}

export type UpdateDocumentShareabilityEventDetails = {
  version: Version
  documentDisplayName: string
  shareabilityStatus: ShareabilityStatus
  notLatestRevision?: boolean
}

export type EventDetails =
  | GrantOrDeleteRoleEventDetails
  | UpdateRoleEventDetails
  | PublishOrDeleteVersionEventDetails
  | PublishNewRevisionEventDetails
  | PatchVersionMetaEventDetails
  | PatchPackageMetaEventDetails
  | CreateOrDeleteManualGroupEventDetails
  | UpdateOperationsGroupParametersEventDetails
  | UpdateDocumentShareabilityEventDetails

export type ActivityDto = {
  eventType: EventType
  date: string
  principal: Principal
  userId: string
  packageId: string
  packageName: string
  kind: ActivityKind
  params: EventDetails
}

export type ActivityHistoryDto = {
  events: Array<ActivityDto>
}

// DTO

export type GrantOrDeleteRoleActivityDetails = GrantOrDeleteRoleEventDetails

export type UpdateRoleActivityDetails = UpdateRoleEventDetails

export type PublishOrDeleteVersionActivityDetails = PublishOrDeleteVersionEventDetails

export type PublishNewRevisionActivityDetails = PublishNewRevisionEventDetails

export type PatchVersionMetaActivityDetails = PatchVersionMetaEventDetails

export type PatchPackageMetaActivityDetails = PatchPackageMetaEventDetails

export type CreateOrDeleteManualGroupActivityDetails = CreateOrDeleteManualGroupEventDetails

export type UpdateOperationsGroupParametersActivityDetails = UpdateOperationsGroupParametersEventDetails

export type UpdateDocumentShareabilityActivityDetails = UpdateDocumentShareabilityEventDetails

export type ActivityDetails =
  | GrantOrDeleteRoleActivityDetails
  | UpdateRoleActivityDetails
  | PublishOrDeleteVersionActivityDetails
  | PublishNewRevisionActivityDetails
  | PatchVersionMetaActivityDetails
  | PatchPackageMetaActivityDetails
  | CreateOrDeleteManualGroupActivityDetails
  | UpdateOperationsGroupParametersActivityDetails
  | UpdateDocumentShareabilityActivityDetails

export type Activity = {
  activityType: ActivityEventType
  date: string
  principal: Principal
  userId: string
  packageId: string
  packageName: string
  kind: ActivityKind
  details: ActivityDetails
}

export type Activities = ReadonlyArray<Activity>
