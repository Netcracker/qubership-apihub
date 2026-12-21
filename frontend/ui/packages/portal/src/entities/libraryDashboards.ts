import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import type { VersionStatus } from '@netcracker/qubership-apihub-ui-shared/entities/version-status'

import type { CatalogItemDto, LibraryChangeDto, LibraryChangeSeverity, LibraryChangeType, LibraryClassDetailsDto, LibraryClassDto, MavenLibraryDto } from './libraries'

export type DashboardDto =
  & Omit<
    CatalogItemDto,
    | 'catalogItemId'
    | 'kind'
    | 'language'
    | 'repository'
    | 'coordinates'
    | 'coordinatesKey'
    | 'lastReleaseVersionDetails'
  >
  & Readonly<{
    dashboardId: Key
    permissions?: MavenLibraryDto['permissions']
  }>

export type DashboardCreateDto = Pick<DashboardDto, 'name' | 'alias' | 'parentPackageId' | 'description'> & {
  defaultRole?: string
}

export type DashboardSource = Readonly<{
  dashboardId: Key
  dashboardVersion?: string
  previousDashboardVersion?: string
  libraryId: Key
  version?: string
  previousVersion?: string
  paths: string[][] | null
}>

export type DashboardClass = LibraryClassDto & DashboardSource & Readonly<{ usedBy: readonly string[] | null }>
export type DashboardClassDetails = DashboardSource & LibraryClassDetailsDto & Readonly<{ usedBy: readonly string[] }>

type DashboardCounts = {
  changeCounts: Readonly<Record<LibraryChangeSeverity, number>>
  changeTypeCounts: Readonly<Record<LibraryChangeType, number>>
}
export type DashboardComparison = DashboardCounts & {
  comparisonId: string
  dashboardId: Key
  version: string
  previousVersion: string
}
export type DashboardComparisonReference = DashboardCounts & DashboardSource
export type DashboardChangedClass =
  & Pick<DashboardClass, 'classId' | 'kind' | 'usedBy'>
  & DashboardSource
  & Pick<DashboardCounts, 'changeCounts'>
export type DashboardChange = LibraryChangeDto & DashboardSource & { usedBy: string[] | null }

export type DashboardReference =
  & Readonly<{ version: string }>
  & (
    | { libraryId: Key; dashboardId?: never }
    | { dashboardId: Key; libraryId?: never }
  )

export type DashboardReferenceTree = DashboardReference & { references?: DashboardReferenceTree[] | null }

export type DashboardPublication = Readonly<{
  version: string
  status: VersionStatus
  previousVersion?: string
  labels?: string[]
  jdeps?: string
  references: readonly DashboardReference[]
}>

export type DashboardVersionDto = Readonly<{
  dashboardId: Key
  version: string
  revision: number
  previousVersion?: string
  status: VersionStatus
  labels?: string[] | null
  createdAt: string
  createdBy: string
  buildId: string
}>
