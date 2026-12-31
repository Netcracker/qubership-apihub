import type { JavaApiTypeKind } from '@netcracker/qubership-apihub-api-doc-viewer'
import {
  ANNOTATION_CHANGE_SEVERITY,
  BREAKING_CHANGE_SEVERITY,
  type ChangeSeverity,
  type ChangesSummary,
  NON_BREAKING_CHANGE_SEVERITY,
} from '@netcracker/qubership-apihub-ui-shared/entities/change-severities'

import type { LibraryChangeSeverity, LibraryChangesSummaryDto, LibraryClassKind } from '@portal/entities/libraries'
import { CONTRACTS_PAGE } from '@portal/routes'
import {
  getLibraryJavaClassPath,
  getLibraryVersionPath,
} from '@portal/routes/root/LibraryPage/LibraryVersionPage/libraryVersion'

import { LIBRARY_CLASS_TYPE_KINDS } from './libraryClassPresentation'
import { JAVA_CLASS_SEARCH_PARAM } from './useSelectedJavaClass'
import type { LibraryClassListItem } from './libraryClassListItem'

export const JAVA_TYPE_FILTER_SEARCH_PARAM = 'javaType'
export const JAVA_DOCUMENT_SEARCH_PARAM = 'document'
export const JAVA_CLASSES_EMPTY_MESSAGE = 'No Java types'
const PREVIOUS_LIBRARY_ID_SEARCH_PARAM = 'previousLibraryId'
const PREVIOUS_VERSION_SEARCH_PARAM = 'previousVersion'

export const JAVA_CHANGE_SEVERITIES: ReadonlySet<ChangeSeverity> = new Set([
  BREAKING_CHANGE_SEVERITY,
  NON_BREAKING_CHANGE_SEVERITY,
  ANNOTATION_CHANGE_SEVERITY,
])

export type JavaTypeFilterValue = JavaApiTypeKind
export type PreviousLibraryVersion = { previousLibraryId?: string; previousVersion?: string }
export type JavaApiDocumentKind = 'report' | 'diff'
export type JavaChangesSummary = Pick<
  ChangesSummary,
  typeof BREAKING_CHANGE_SEVERITY | typeof NON_BREAKING_CHANGE_SEVERITY | typeof ANNOTATION_CHANGE_SEVERITY
>

export const JAVA_TYPE_FILTER_TITLES: Record<JavaTypeFilterValue, string> = {
  CLASS: 'Classes',
  INTERFACE: 'Interfaces',
  ENUM: 'Enums',
  ANNOTATION: 'Annotation types',
  RECORD: 'Records',
}

export const JAVA_TYPE_FILTER_OPTIONS: readonly JavaTypeFilterValue[] = [
  'CLASS',
  'INTERFACE',
  'ENUM',
  'ANNOTATION',
  'RECORD',
]

export const NO_JAVA_CHANGES: JavaChangesSummary = {
  [BREAKING_CHANGE_SEVERITY]: 0,
  [NON_BREAKING_CHANGE_SEVERITY]: 0,
  [ANNOTATION_CHANGE_SEVERITY]: 0,
}

const MEMBER_KIND_TITLES = [
  ['FIELD', 'field', 'fields'],
  ['CONSTRUCTOR', 'constructor', 'constructors'],
  ['METHOD', 'method', 'methods'],
] as const

export function parseJavaTypeFilter(raw: string | null): JavaTypeFilterValue | undefined {
  return JAVA_TYPE_FILTER_OPTIONS.find(option => option === raw)
}

export function parseJavaSeverityFilters(raw: readonly ChangeSeverity[]): LibraryChangeSeverity[] {
  return raw.filter((value): value is LibraryChangeSeverity => JAVA_CHANGE_SEVERITIES.has(value))
}

export function formatMemberCounts(counts: LibraryClassListItem['memberKindCounts'], separator: string): string {
  const parts = MEMBER_KIND_TITLES
    .filter(([kind]) => counts[kind] > 0)
    .map(([kind, one, many]) => `${counts[kind]} ${counts[kind] === 1 ? one : many}`)
  return parts.length > 0 ? parts.join(separator) : '—'
}

export function toLibraryClassKinds(javaType: JavaTypeFilterValue | undefined): LibraryClassKind[] | undefined {
  const kind = (Object.keys(LIBRARY_CLASS_TYPE_KINDS) as LibraryClassKind[])
    .find(kind => LIBRARY_CLASS_TYPE_KINDS[kind] === javaType)
  return kind ? [kind] : undefined
}

export function filterJavaClasses(
  classes: ReadonlyArray<LibraryClassListItem>,
  searchValue: string,
  javaType: JavaTypeFilterValue | undefined,
): LibraryClassListItem[] {
  const phrase = searchValue.trim().toLowerCase().replaceAll('$', '.')
  // people type `Outer.Inner`, the binary name is `org.example.Outer$Inner`; normalize both sides
  return classes.filter(({ className, typeKind }) =>
    (!phrase || className.replaceAll('$', '.').toLowerCase().includes(phrase)) &&
    (!javaType || typeKind === javaType),
  )
}

export function isJavaReferenceTargetHidden(
  target: LibraryClassListItem | undefined,
  searchValue: string,
  javaType: JavaTypeFilterValue | undefined,
): boolean {
  return !!target && filterJavaClasses([target], searchValue, javaType).length === 0
}

export function getJavaReferenceLink(
  libraryId: string,
  versionId: string,
  className: string,
  javaType?: JavaTypeFilterValue,
  targetTypeKind?: JavaApiTypeKind,
  previous?: PreviousLibraryVersion,
): { pathname: string; search: string } {
  const query = new URLSearchParams({ [JAVA_CLASS_SEARCH_PARAM]: className })
  // Keep the type filter only when it matches the target or when target kind is unknown.
  // Dropping a mismatched filter up front avoids an extra fetch and flicker in LibraryReferenceTab.
  if (javaType && (!targetTypeKind || targetTypeKind === javaType)) {
    query.set(JAVA_TYPE_FILTER_SEARCH_PARAM, javaType)
  }
  setPreviousLibraryVersion(query, previous)
  return {
    pathname: getLibraryVersionPath(libraryId, versionId, CONTRACTS_PAGE),
    search: `?${query}`,
  }
}

export function getJavaClassPageLink(
  libraryId: string,
  versionId: string,
  className: string,
  kind: 'diff',
  previous?: PreviousLibraryVersion,
): { pathname: string; search: string } {
  const query = new URLSearchParams({ [JAVA_DOCUMENT_SEARCH_PARAM]: kind })
  setPreviousLibraryVersion(query, previous)
  return {
    pathname: getLibraryJavaClassPath(libraryId, versionId, className),
    search: `?${query}`,
  }
}

export function getPreviousLibraryVersion(query: URLSearchParams): PreviousLibraryVersion {
  return {
    previousLibraryId: query.get(PREVIOUS_LIBRARY_ID_SEARCH_PARAM) ?? undefined,
    previousVersion: query.get(PREVIOUS_VERSION_SEARCH_PARAM) ?? undefined,
  }
}

export function setPreviousLibraryVersion(query: URLSearchParams, previous?: PreviousLibraryVersion): void {
  if (previous?.previousLibraryId) {
    query.set(PREVIOUS_LIBRARY_ID_SEARCH_PARAM, previous.previousLibraryId)
  }
  if (previous?.previousVersion) {
    query.set(PREVIOUS_VERSION_SEARCH_PARAM, previous.previousVersion)
  }
}

export function toChangesSummary(
  counts: Pick<LibraryChangesSummaryDto['changeCounts'], keyof JavaChangesSummary>,
): JavaChangesSummary {
  return {
    [BREAKING_CHANGE_SEVERITY]: counts[BREAKING_CHANGE_SEVERITY],
    [NON_BREAKING_CHANGE_SEVERITY]: counts[NON_BREAKING_CHANGE_SEVERITY],
    [ANNOTATION_CHANGE_SEVERITY]: counts[ANNOTATION_CHANGE_SEVERITY],
  }
}
