import type {
  ANNOTATION_CHANGE_SEVERITY,
  BREAKING_CHANGE_SEVERITY,
  NON_BREAKING_CHANGE_SEVERITY,
} from '@netcracker/qubership-apihub-ui-shared/entities/change-severities'
import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import type { PackagePermission } from '@netcracker/qubership-apihub-ui-shared/entities/package-permissions'
import type { PackageSummary } from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import type { Principal } from '@netcracker/qubership-apihub-ui-shared/entities/principals'
import type { VersionStatus } from '@netcracker/qubership-apihub-ui-shared/entities/version-status'

export const LibraryErrorCodes = {
  ALREADY_EXISTS: '3001',
  INVALID_COORDINATES: '3002',
  REPOSITORY_NOT_CONFIGURED: '3003',
  VERSION_ALREADY_EXISTS: '3101',
  VERSION_NOT_FOUND_IN_REGISTRY: '3103',
  PREVIOUS_VERSION_NOT_FOUND: '3105',
  IMPORT_ALREADY_RUNNING: '3107',
  BUILD_NOT_FOUND: '3305',
} as const

export const LIBRARY_ERROR_MESSAGES: ReadonlyMap<string, string> = new Map([
  [
    LibraryErrorCodes.ALREADY_EXISTS,
    'Duplicate Maven coordinates. A library with this repository name and Maven GA is already registered. Use the existing library to publish versions, or change the coordinates.',
  ],
  [LibraryErrorCodes.INVALID_COORDINATES, 'Invalid Maven coordinates. Check Maven GroupId and ArtifactId.'],
  [LibraryErrorCodes.REPOSITORY_NOT_CONFIGURED, 'This repository is not configured in APIHUB.'],
  [LibraryErrorCodes.VERSION_ALREADY_EXISTS, 'This version is already published in this library.'],
  [LibraryErrorCodes.VERSION_NOT_FOUND_IN_REGISTRY, 'This version is not found in the registry.'],
  [LibraryErrorCodes.PREVIOUS_VERSION_NOT_FOUND, 'The selected previous version is not found in this library.'],
])

export type MavenLibraryCreateDto = Readonly<{
  alias: string
  name: string
  language: typeof LibraryLanguages.JAVA
  repository: string
  coordinates: Readonly<{
    groupId: string
    artifactId: string
    classifier?: string
  }>
  parentPackageId?: Key
  description?: string
  defaultRole?: string
}>

export type MavenLibraryDto =
  & MavenLibraryCreateDto
  & Readonly<{
    libraryId: Key
    coordinatesKey: string
    isFavorite: boolean
    permissions?: PackagePermission[]
    createdAt?: string
    createdBy?: string
  }>

export type MavenLibraryUpdateDto = Partial<Pick<MavenLibraryCreateDto, 'name' | 'description' | 'defaultRole'>>

export const LibraryLanguages = { JAVA: 'java', GO: 'go', JS: 'js' } as const

type LibraryLanguage = typeof LibraryLanguages[keyof typeof LibraryLanguages]

export const CatalogItemKinds = {
  LIBRARY: 'library',
  DASHBOARD: 'dashboard',
} as const

export type CatalogItemKind = typeof CatalogItemKinds[keyof typeof CatalogItemKinds]

type CatalogItemCoordinatesDto =
  & Partial<MavenLibraryCreateDto['coordinates']>
  & Readonly<{
    modulePath?: string
    packageName?: string
    scope?: string
  }>

export type CatalogItemDto = Readonly<{
  catalogItemId: Key
  kind: CatalogItemKind
  alias: string
  name: string
  description?: string
  parentPackageId: Key
  defaultRole: string
  isFavorite: boolean
  createdAt: string
  createdBy: string
  language?: LibraryLanguage
  repository?: string
  coordinates?: CatalogItemCoordinatesDto
  coordinatesKey?: string
  lastReleaseVersionDetails?: Readonly<{ version: string; summary?: PackageSummary }>
}>

export type CatalogItemsDto = Readonly<{ items: readonly CatalogItemDto[] }>

export type LibraryCatalogItem =
  & Pick<CatalogItemDto, 'name' | 'description' | 'parentPackageId' | 'isFavorite' | 'lastReleaseVersionDetails'>
  & Readonly<{ libraryId: Key }>

export type LibrarySearchResultDto =
  & Pick<MavenLibraryDto, 'libraryId' | 'name'>
  & Partial<Pick<MavenLibraryDto, 'alias' | 'repository' | 'coordinatesKey'>>
  & Readonly<{ kind: CatalogItemKind; language?: LibraryLanguage }>

export type JavaClassSearchResultDto =
  & Pick<LibraryVersionDto, 'libraryId' | 'version'>
  & Pick<LibraryClassDto, 'classId' | 'qualifiedName' | 'packageName'>
  & Partial<Pick<LibraryClassDto, 'kind'>>
  & Partial<Pick<LibraryMethodDto, 'methodId' | 'signature'>>

export type JavaClassSearchResultsDto = Readonly<{ classes: JavaClassSearchResultDto[] }>

export type LibraryRegistriesDto = Readonly<{
  registries: ReadonlyArray<
    Readonly<{
      registryId: string
      type: string
      baseUrl: string
      name?: string
    }>
  >
}>

export type LibraryRepositoriesDto = Readonly<{
  repositories: ReadonlyArray<Readonly<{ repository: string; registryId: string }>>
}>

export type LibraryRepository = LibraryRepositoriesDto['repositories'][number] & Readonly<{ registryName: string }>

export type LibraryVersionImportDto = Readonly<{
  version: string
  status: VersionStatus
  previousVersion?: string
  labels: string[]
}>

export type LibraryVersionImportResponseDto = Readonly<{ buildId: string }>

export const LibraryBuildStatuses = {
  NOT_STARTED: 'none',
  RUNNING: 'running',
  COMPLETE: 'complete',
  ERROR: 'error',
} as const

export type LibraryBuildStatus = typeof LibraryBuildStatuses[keyof typeof LibraryBuildStatuses]

export type LibraryBuildStatusDto = Readonly<{
  buildId: string
  buildType: 'import' | 'java-upgrade-impact'
  libraryId: Key
  version: string
  status: LibraryBuildStatus
  message: string
}>

export type DashboardBuildStatusDto = Omit<LibraryBuildStatusDto, 'libraryId' | 'buildType'> & {
  buildType: 'publish-dashboard'
  dashboardId: Key
}

export type LibraryVersionDto =
  & Omit<LibraryVersionImportDto, 'labels'>
  & Readonly<{
    libraryId: Key
    status: VersionStatus
    labels?: string[]
    createdAt?: string
    createdBy: Principal
    statistics?: Readonly<{
      classCount: number
      interfaceCount: number
      enumCount: number
      annotationTypeCount: number
      recordCount: number
    }>
    metadata?: Readonly<{
      buildId?: string
    }>
  }>

export type LibraryVersion = Omit<LibraryVersionDto, 'labels'> & Readonly<{ labels: string[] }>

export const LibraryVersionSortBy = { VERSION: 'version', CREATED_AT: 'createdAt' } as const
export type LibraryVersionSortBy = typeof LibraryVersionSortBy[keyof typeof LibraryVersionSortBy]

export const LibraryVersionSortOrder = { ASC: 'asc', DESC: 'desc' } as const
export type LibraryVersionSortOrder = typeof LibraryVersionSortOrder[keyof typeof LibraryVersionSortOrder]

export type LibraryVersions = Readonly<{ versions: LibraryVersion[] }>

export type LibraryVersionsDto = Readonly<{
  versions: LibraryVersionDto[]
}>

export type LibraryAvailableVersionsDto = Readonly<{
  versions: ReadonlyArray<Readonly<{ version: string }>>
}>

export type LibraryVersionUpdateDto = Pick<LibraryVersion, 'status' | 'labels'>

export type LibraryJavaApiDocumentDto = Readonly<Record<string, unknown>>

export const JavaModifiers = {
  PUBLIC: 'public',
  PROTECTED: 'protected',
  ABSTRACT: 'abstract',
  STATIC: 'static',
  FINAL: 'final',
  DEFAULT: 'default',
  SYNCHRONIZED: 'synchronized',
  TRANSIENT: 'transient',
  VOLATILE: 'volatile',
} as const

export type JavaModifier = typeof JavaModifiers[keyof typeof JavaModifiers]

export type LibraryTypeLinkDto = Readonly<{
  qualifiedName: string
  classId?: string
  kind?: LibraryClassDto['kind']
}>

export const LibraryClassKinds = {
  CLASS: 'class',
  INTERFACE: 'interface',
  ENUM: 'enum',
  ANNOTATION: 'annotation',
  RECORD: 'record',
} as const

export type LibraryClassKind = typeof LibraryClassKinds[keyof typeof LibraryClassKinds]

export type LibraryClassDto = Readonly<{
  classId: string
  kind: LibraryClassKind
  qualifiedName: string
  packageName?: string
  modifiers: JavaModifier[]
  deprecated: boolean
  methodCount: number
  constructorCount: number
  fieldCount: number
}>

export type LibraryClassesDto = Readonly<{ classes: LibraryClassDto[] }>

export type LibrarySignatureTypeRefDto = Readonly<{
  start: number
  end: number
  qualifiedName: string
  classId?: string
  kind?: LibraryClassDto['kind']
}>

export type LibraryMethodDto = Readonly<{
  classId: string
  methodId: string
  name: string
  signature: string
  modifiers: JavaModifier[]
  deprecated: boolean
  typeRefs?: LibrarySignatureTypeRefDto[]
}>

export type LibraryFieldDto = Readonly<{
  classId: string
  name: string
  type: string
  signature: string
  modifiers: JavaModifier[]
  deprecated: boolean
  enumConstant: boolean
  typeRefs?: LibrarySignatureTypeRefDto[]
}>

export type LibraryClassDetailsDto =
  & LibraryClassDto
  & Readonly<{
    superclass?: LibraryTypeLinkDto
    interfaces: LibraryTypeLinkDto[]
    methods: LibraryMethodDto[]
    constructors: LibraryMethodDto[]
    fields: LibraryFieldDto[]
    nestedClasses: readonly { classId: string; kind: LibraryClassDto['kind'] }[]
  }>

export const LibraryChangeStatuses = {
  ADDED: 'added',
  REMOVED: 'removed',
  CHANGED: 'changed',
} as const

export type LibraryChangeStatus = typeof LibraryChangeStatuses[keyof typeof LibraryChangeStatuses]

export const LibraryChangeTypes = {
  ...LibraryChangeStatuses,
  DEPRECATED: 'deprecated',
} as const

export type LibraryChangeType = typeof LibraryChangeTypes[keyof typeof LibraryChangeTypes]

export type LibraryChangeSeverity =
  | typeof BREAKING_CHANGE_SEVERITY
  | typeof NON_BREAKING_CHANGE_SEVERITY
  | typeof ANNOTATION_CHANGE_SEVERITY

export type LibraryChangeDetailsDto = Readonly<{
  elementType: string
  member?: string
  name?: string
  type?: string
  enumConstant?: boolean
  modifiers?: readonly JavaModifier[]
  deprecated?: boolean
  superclass?: string
  interfaces?: readonly string[]
  changeTypes?: readonly string[]
  status?: string
  binaryCompatible?: boolean
  sourceCompatible?: boolean
  breaking?: boolean
  semver?: string
  details?: string
}>

export type LibraryChangeDto = Readonly<{
  changeId: string
  classId: string
  kind?: string
  methodId?: string
  changeType: LibraryChangeType
  severity?: string
  description?: string
  details: LibraryChangeDetailsDto
}>

export type LibraryNestedClassChangeDto = Readonly<{
  classId: string
  kind: LibraryClassDto['kind']
  status: LibraryChangeStatus
  severity: LibraryChangeSeverity
}>

export type LibraryChangesSummaryDto = Readonly<{
  comparisonId: string
  libraryId: Key
  version: string
  previousLibraryId: Key
  previousVersion: string
  changeCounts: Readonly<Record<LibraryChangeSeverity, number>>
  changeTypeCounts: Readonly<Record<LibraryChangeType, number>>
}>

export type LibraryChangedClassDto = Readonly<{
  classId: string
  kind: LibraryClassDto['kind']
  status: LibraryChangeStatus
  changeCounts: LibraryChangesSummaryDto['changeCounts']
  memberCounts: Readonly<{ methods: number; constructors: number; fields: number }>
}>

export type LibraryChangedClassesDto = Readonly<{
  comparison: LibraryChangesSummaryDto
  classes: readonly LibraryChangedClassDto[]
}>

export type LibraryChangesDto = Readonly<{
  comparison: LibraryChangesSummaryDto
  changes: readonly LibraryChangeDto[]
  nestedChanges?: readonly LibraryNestedClassChangeDto[]
}>

export function toLibraryCatalogItems(items: readonly CatalogItemDto[]): LibraryCatalogItem[] {
  return items.filter(item => item.kind === CatalogItemKinds.LIBRARY).map(item => ({
    libraryId: item.catalogItemId,
    name: item.name,
    description: item.description,
    parentPackageId: item.parentPackageId,
    isFavorite: item.isFavorite,
    lastReleaseVersionDetails: item.lastReleaseVersionDetails,
  }))
}

export function toLibrarySearchResults(items: readonly CatalogItemDto[]): LibrarySearchResultDto[] {
  return items.map(item => ({
    kind: item.kind,
    libraryId: item.catalogItemId,
    name: item.name,
    alias: item.alias,
    ...(item.kind === CatalogItemKinds.LIBRARY && {
      repository: item.repository,
      coordinatesKey: item.coordinatesKey,
      language: item.language,
    }),
  }))
}

export function toLibraryVersion(value: LibraryVersionDto): LibraryVersion {
  return { ...value, labels: value.labels ?? [] }
}
