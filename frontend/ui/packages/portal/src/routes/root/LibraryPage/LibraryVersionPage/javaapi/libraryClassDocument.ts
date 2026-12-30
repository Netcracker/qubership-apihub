import type { JavaApiTypeKind } from '@netcracker/qubership-apihub-api-doc-viewer'

import type {
  LibraryChangeDetailsDto,
  LibraryChangeDto,
  LibraryChangeSeverity,
  LibraryClassDetailsDto,
  LibraryClassDto,
  LibraryFieldDto,
  LibraryJavaApiDocumentDto,
  LibraryMethodDto,
  LibraryNestedClassChangeDto,
  LibraryTypeLinkDto,
} from '@portal/entities/libraries'

import type { LibraryClassListItem } from './libraryClassListItem'
import { LIBRARY_CLASS_TYPE_KINDS, splitLibraryClassName } from './libraryClassPresentation'

type JdiffTypeRef = Readonly<{
  qualifiedName: string
  className?: string
  typeKind?: JavaApiTypeKind
}>

type JdiffRow =
  & Omit<LibraryChangeDetailsDto, 'status' | 'changeTypes' | 'breaking'>
  & Readonly<{
    className: string
    status: string
    changeTypes: readonly string[]
    breaking: boolean
    severity?: LibraryChangeSeverity
  }>

type JdiffChangeRow = JdiffRow & Readonly<{ severity: LibraryChangeSeverity }>
type ReportableLibraryChange = Readonly<{ row: JdiffChangeRow; methodId?: string }>

const SEVERITY_PRIORITY: Record<LibraryChangeSeverity, number> = { breaking: 3, 'non-breaking': 2, annotation: 1 }
const STATUS_PRIORITY: Record<string, number> = { REMOVED: 4, NEW: 3, MODIFIED: 2, UNCHANGED: 1 }
const SEMVER_PRIORITY: Record<string, number> = { MAJOR: 4, MINOR: 3, PATCH: 2, NONE: 1 }
const MEMBER_ELEMENT_TYPES = new Set(['FIELD', 'CONSTRUCTOR', 'METHOD'])

const NESTED_STATUS_TO_JDIFF: Readonly<Record<LibraryNestedClassChangeDto['status'], string>> = {
  added: 'NEW',
  removed: 'REMOVED',
  changed: 'MODIFIED',
}

const CHANGE_TYPE_STATUSES: Readonly<Record<LibraryChangeDto['changeType'], string>> = {
  added: 'NEW',
  removed: 'REMOVED',
  deprecated: 'UNCHANGED',
  changed: 'MODIFIED',
}

export function toJdiffTypeRow(
  cls:
    & Pick<LibraryClassDto, 'classId' | 'kind'>
    & Partial<Pick<LibraryClassDto, 'modifiers' | 'deprecated'>>
    & Partial<Pick<LibraryClassDetailsDto, 'superclass' | 'interfaces'>>,
): JdiffRow {
  const superclass = cls.superclass ? toTypeLinkName(cls.superclass) : undefined
  const interfaces = cls.interfaces !== undefined
    ? cls.interfaces.map(toTypeLinkName).filter((name): name is string => name !== undefined)
    : undefined
  return {
    className: cls.classId,
    elementType: LIBRARY_CLASS_TYPE_KINDS[cls.kind],
    status: 'UNCHANGED',
    changeTypes: [],
    breaking: false,
    ...(cls.modifiers !== undefined ? { modifiers: cls.modifiers } : {}),
    ...(cls.deprecated !== undefined ? { deprecated: cls.deprecated } : {}),
    ...(superclass !== undefined ? { superclass } : {}),
    ...(interfaces !== undefined ? { interfaces } : {}),
  }
}

export function toJdiffMemberRow(method: LibraryMethodDto, elementType: 'METHOD' | 'CONSTRUCTOR'): JdiffRow {
  return {
    className: method.classId,
    elementType: elementType,
    member: method.signature,
    modifiers: method.modifiers,
    deprecated: method.deprecated,
    status: 'UNCHANGED',
    changeTypes: [],
    breaking: false,
  }
}

// the signature is the jdiff field member, `<type> <name>`
export function toJdiffFieldRow(field: LibraryFieldDto): JdiffRow {
  return {
    className: field.classId,
    elementType: 'FIELD',
    member: field.signature,
    name: field.name,
    type: field.type,
    enumConstant: field.enumConstant,
    modifiers: field.modifiers,
    deprecated: field.deprecated,
    status: 'UNCHANGED',
    changeTypes: [],
    breaking: false,
  }
}

function toJdiffClassMemberRows(cls: LibraryClassDetailsDto): JdiffRow[] {
  return [
    ...cls.fields.map(toJdiffFieldRow),
    ...cls.constructors.map(constructor => toJdiffMemberRow(constructor, 'CONSTRUCTOR')),
    ...cls.methods.map(method => toJdiffMemberRow(method, 'METHOD')),
  ]
}

export function toClassReportRows(details: LibraryClassDetailsDto | null): JdiffRow[] {
  if (!details) {
    return []
  }
  const rows = [toJdiffTypeRow(details)]
  const classIds = new Set([details.classId])
  details.nestedClasses.forEach(cls => {
    if (classIds.has(cls.classId)) {
      return
    }
    rows.push(toJdiffTypeRow(cls))
    classIds.add(cls.classId)
  })
  return [...rows, ...toJdiffClassMemberRows(details)]
}

export function toClassTypeRefs(details: LibraryClassDetailsDto | null): JdiffTypeRef[] {
  if (!details) {
    return []
  }
  const aliases = new Map<string, { qualifiedName: string; className: string }>()
  const typeKinds = new Map<string, JavaApiTypeKind>()
  const members = [...details.methods, ...details.constructors, ...details.fields]
  const localRefs: LibraryTypeLinkDto[] = [
    ...(details.superclass ? [details.superclass] : []),
    ...details.interfaces,
    ...members.flatMap(member => member.typeRefs ?? []),
    ...details.nestedClasses.map(cls => ({ qualifiedName: cls.classId, classId: cls.classId, kind: cls.kind })),
  ]
  for (let classId = toEnclosingClassId(details.classId); classId; classId = toEnclosingClassId(classId)) {
    localRefs.push({ qualifiedName: classId, classId: classId })
  }
  localRefs.forEach(ref => {
    const className = ref.classId
    if (!className?.trim() || !ref.qualifiedName.trim() || className === details.classId) {
      return
    }
    const typeKind = ref.kind === undefined ? undefined : LIBRARY_CLASS_TYPE_KINDS[ref.kind]
    if (typeKind !== undefined && !typeKinds.has(className)) {
      typeKinds.set(className, typeKind)
    }
    aliases.set(JSON.stringify([ref.qualifiedName, className]), { qualifiedName: ref.qualifiedName, className: className })
  })
  return Array.from(aliases.values(), alias => {
    const typeKind = typeKinds.get(alias.className)
    return typeKind === undefined ? alias : { ...alias, typeKind: typeKind }
  })
}

function toEnclosingClassId(classId: string): string | undefined {
  const simpleNameStart = classId.lastIndexOf('.') + 1
  if (classId.length < 2) {
    return undefined
  }
  const separator = classId.lastIndexOf('$', classId.length - 2)
  return separator > simpleNameStart ? classId.slice(0, separator) : undefined
}

export function toLibraryClassListItems(classes: readonly LibraryClassDto[]): LibraryClassListItem[] {
  return classes.map(cls => ({
    className: cls.classId,
    ...splitLibraryClassName(cls.classId),
    typeKind: LIBRARY_CLASS_TYPE_KINDS[cls.kind],
    modifiers: cls.modifiers,
    deprecated: cls.deprecated,
    memberKindCounts: { FIELD: cls.fieldCount, CONSTRUCTOR: cls.constructorCount, METHOD: cls.methodCount },
    memberCount: cls.fieldCount + cls.constructorCount + cls.methodCount,
    changeCounts: { breaking: 0, 'non-breaking': 0, annotation: 0 },
  }))
}

export function toDiffRows(
  current: LibraryClassDetailsDto | undefined,
  changes: readonly LibraryChangeDto[],
  nestedChanges: readonly LibraryNestedClassChangeDto[] = [],
): JdiffRow[] {
  const rows = toClassReportRows(current ?? null)
  const inventoryCount = rows.length
  const indices = new Map<string, number>()
  rows.forEach((row, index) => {
    const key = toJdiffRowKey(row)
    if (key !== undefined && !indices.has(key)) {
      indices.set(key, index)
    }
  })
  const methodIndices = new Map<string, number>()
  current?.constructors.forEach(method => indexInventoryMethod(method, 'CONSTRUCTOR', indices, methodIndices))
  current?.methods.forEach(method => indexInventoryMethod(method, 'METHOD', indices, methodIndices))
  const changesByIndex = new Map<number, { changes: JdiffChangeRow[]; methodId?: string }>()
  toReportableLibraryChangeRows(changes).forEach(({ row, methodId }) => {
    const key = toJdiffRowKey(row, methodId)
    const methodKey = getMethodKey(row, methodId)
    const matchingMethod = methodKey === undefined ? undefined : methodIndices.get(methodKey)
    const matchingKey = key === undefined ? undefined : indices.get(key)
    const index = matchingMethod ?? matchingKey ?? rows.length
    if (key !== undefined && !indices.has(key)) {
      indices.set(key, index)
    }
    if (methodKey !== undefined) {
      methodIndices.set(methodKey, index)
    }
    const entry = changesByIndex.get(index)
    if (entry) {
      entry.changes.push(row)
      if (!entry.methodId && methodId?.trim()) {
        entry.methodId = methodId.trim()
      }
      return
    }
    changesByIndex.set(index, { changes: [row], methodId: methodId?.trim() || undefined })
    if (index === rows.length) {
      rows.push(row)
    }
  })
  changesByIndex.forEach(({ changes: declarationChanges, methodId }, index) => {
    const change = mergeDeclarationChanges(declarationChanges)
    rows[index] = change.status === 'REMOVED' || index >= inventoryCount
      ? withMemberFallback(change, methodId)
      : mergeDiffRow(rows[index], change)
  })
  // Without class details and without a class row, the change rows' kind is all the page knows about the class
  if (!current) {
    const change = changes.find(change => getTypeKind(change.kind) !== undefined)
    const elementType = getTypeKind(change?.kind)
    if (change && elementType) {
      const row: JdiffRow = {
        className: change.classId,
        elementType: elementType,
        status: 'UNCHANGED',
        changeTypes: [],
        breaking: false,
      }
      const key = toJdiffRowKey(row)
      if (key !== undefined && !indices.has(key)) {
        indices.set(key, rows.length)
        rows.push(row)
      }
    }
  }
  nestedChanges.forEach(change => {
    const row: JdiffRow = {
      className: change.classId,
      elementType: LIBRARY_CLASS_TYPE_KINDS[change.kind],
      status: NESTED_STATUS_TO_JDIFF[change.status],
      changeTypes: [],
      breaking: change.severity === 'breaking',
      severity: change.severity,
    }
    const key = toJdiffRowKey(row)
    const index = key === undefined ? undefined : indices.get(key)
    if (index === undefined) {
      if (key !== undefined) {
        indices.set(key, rows.length)
      }
      rows.push(row)
    } else if (!changesByIndex.has(index) && rows[index].status === 'UNCHANGED' && row.className !== current?.classId) {
      rows[index] = row
    }
  })
  return rows
}

export function isMemberElementType(elementType: string): boolean {
  return MEMBER_ELEMENT_TYPES.has(elementType)
}

export function toJdiffChangeRow(row: LibraryChangeDto): JdiffChangeRow {
  const codes = row.details.changeTypes ?? []
  const changeTypes = row.changeType === 'deprecated' && codes.length === 0 ? ['ANNOTATION_DEPRECATED_ADDED'] : codes
  const kind = getTypeKind(row.kind)
  const elementType = !row.details.member?.trim() && row.details.elementType === 'CLASS' && kind
    ? kind
    : row.details.elementType
  const severity = getChangeSeverity(row, changeTypes)
  const rawStatus = row.details.status?.trim()
  const status = rawStatus && Object.hasOwn(STATUS_PRIORITY, rawStatus)
    ? rawStatus
    : CHANGE_TYPE_STATUSES[row.changeType]
  return {
    ...row.details,
    elementType: elementType,
    className: row.classId,
    status: status,
    changeTypes: changeTypes,
    breaking: severity === 'breaking',
    severity: severity,
  }
}

export function toReportableLibraryChangeRows(
  changes: readonly LibraryChangeDto[],
): ReportableLibraryChange[] {
  const seen = new Set<string>()
  return changes.flatMap(change => {
    if (seen.has(change.changeId)) {
      return []
    }
    seen.add(change.changeId)
    const row = toJdiffChangeRow(change)
    const hasCodes = row.changeTypes.length > 0
    const inherited = !isMemberElementType(row.elementType) &&
      !row.member?.trim() &&
      row.status === 'MODIFIED' &&
      !hasCodes &&
      !row.details?.trim()
    return inherited || (row.status === 'UNCHANGED' && !hasCodes) ? [] : [{ row: row, methodId: change.methodId }]
  })
}

export function toJavaApiDocument(
  rows: readonly JdiffRow[],
  typeRefs?: readonly JdiffTypeRef[],
): LibraryJavaApiDocumentDto {
  return { artifacts: [{ changes: rows }], ...(typeRefs?.length ? { typeRefs: typeRefs } : {}) }
}

// a method keeps its key when only its return type changes: the backend's methodId uses the same erasure
function toJdiffRowKey(row: JdiffRow, methodId?: string): string | undefined {
  if (row.elementType === 'METHOD' || row.elementType === 'CONSTRUCTOR') {
    const trimmedMethodId = methodId?.trim()
    const signature = row.member?.trim() || (trimmedMethodId?.includes('(') ? trimmedMethodId : undefined)
    if (!signature) {
      return undefined
    }
    const normalized = normalizeErasedSignature(signature)
    return normalized === '()' ? undefined : `${row.className}\0${row.elementType}\0${normalized}`
  }
  if (row.elementType === 'FIELD') {
    const fieldName = getJdiffFieldName(row)
    return fieldName ? `${row.className}\0FIELD\0${fieldName}` : undefined
  }
  return `${row.className}\0TYPE`
}

export function getJdiffFieldName(row: Pick<JdiffRow, 'name' | 'member'>): string {
  if (row.name?.trim()) {
    return row.name.trim()
  }
  const member = (row.member ?? '').trim()
  const separator = member.lastIndexOf(' ')
  return separator < 0 ? member : member.slice(separator + 1)
}

function mergeDiffRow(existing: JdiffRow, incoming: JdiffRow): JdiffRow {
  const elementType = !incoming.member && incoming.elementType === 'CLASS' &&
    !existing.member && existing.elementType !== 'CLASS'
    ? existing.elementType
    : incoming.elementType
  const modifiers = incoming.modifiers ?? existing.modifiers
  const deprecated = incoming.deprecated ?? existing.deprecated
  const superclass = incoming.superclass?.trim() ? incoming.superclass : existing.superclass
  const interfaces = incoming.interfaces ?? existing.interfaces
  const name = incoming.name?.trim() ? incoming.name : existing.name
  const member = incoming.member?.trim() ? incoming.member : existing.member
  const type = incoming.type?.trim() ? incoming.type : (member === existing.member ? existing.type : undefined)
  const enumConstant = incoming.enumConstant ?? existing.enumConstant
  return {
    className: incoming.className,
    elementType: elementType,
    status: incoming.status,
    changeTypes: incoming.changeTypes,
    breaking: incoming.breaking,
    ...(member !== undefined ? { member: member } : {}),
    ...(incoming.details !== undefined ? { details: incoming.details } : {}),
    ...(incoming.severity !== undefined ? { severity: incoming.severity } : {}),
    ...(incoming.binaryCompatible !== undefined ? { binaryCompatible: incoming.binaryCompatible } : {}),
    ...(incoming.sourceCompatible !== undefined ? { sourceCompatible: incoming.sourceCompatible } : {}),
    ...(incoming.semver !== undefined ? { semver: incoming.semver } : {}),
    ...(modifiers !== undefined ? { modifiers: modifiers } : {}),
    ...(deprecated !== undefined ? { deprecated: deprecated } : {}),
    ...(superclass !== undefined ? { superclass: superclass } : {}),
    ...(interfaces !== undefined ? { interfaces: interfaces } : {}),
    ...(name !== undefined ? { name: name } : {}),
    ...(type !== undefined ? { type: type } : {}),
    ...(enumConstant !== undefined ? { enumConstant: enumConstant } : {}),
  }
}

export function parseJdiffExecutableSignature(member: string): { name: string; parameters: string } {
  const open = member.indexOf('(')
  const declaration = (open < 0 ? member : member.slice(0, open)).trim()
  const name = declaration.split(/\s+/).at(-1) ?? ''
  const close = member.lastIndexOf(')')
  const parameters = open < 0 ? '' : member.slice(open + 1, close > open ? close : undefined).trim()
  return { name: name, parameters: parameters }
}

function normalizeErasedSignature(member: string): string {
  const { name, parameters } = parseJdiffExecutableSignature(member)
  return `${name}(${parameters.replace(/\s*,\s*/g, ',')})`
}

function getMethodKey(row: Pick<JdiffRow, 'elementType' | 'className'>, methodId?: string): string | undefined {
  if (methodId?.trim() && (row.elementType === 'METHOD' || row.elementType === 'CONSTRUCTOR')) {
    return `${row.className}\0${row.elementType}\0${methodId.trim()}`
  }
  return undefined
}

function withMemberFallback(row: JdiffChangeRow, methodId?: string): JdiffChangeRow {
  if (row.member?.trim()) {
    return row
  }
  if (row.elementType === 'METHOD' || row.elementType === 'CONSTRUCTOR') {
    const trimmedMethodId = methodId?.trim()
    return trimmedMethodId ? { ...row, member: trimmedMethodId } : row
  }
  if (row.elementType === 'FIELD') {
    const fieldName = row.name?.trim()
    if (!fieldName) {
      return row
    }
    const fieldType = row.type?.trim()
    return { ...row, member: fieldType ? `${fieldType} ${fieldName}` : fieldName }
  }
  return row
}

function indexInventoryMethod(
  method: LibraryMethodDto,
  elementType: 'METHOD' | 'CONSTRUCTOR',
  indices: ReadonlyMap<string, number>,
  methodIndices: Map<string, number>,
): void {
  const row = toJdiffMemberRow(method, elementType)
  const methodKey = getMethodKey(row, method.methodId)
  const key = toJdiffRowKey(row)
  const index = key === undefined ? undefined : indices.get(key)
  if (methodKey && index !== undefined) {
    methodIndices.set(methodKey, index)
  }
}

function getTypeKind(kind: string | undefined): JavaApiTypeKind | undefined {
  const normalized = kind?.toLowerCase()
  return Object.entries(LIBRARY_CLASS_TYPE_KINDS).find(([key]) => key === normalized)?.[1]
}

function getChangeSeverity(row: LibraryChangeDto, changeTypes: readonly string[]): LibraryChangeSeverity {
  if (row.severity === 'breaking' || row.severity === 'non-breaking' || row.severity === 'annotation') {
    return row.severity
  }
  if (row.details.breaking) {
    return 'breaking'
  }
  return changeTypes.length > 0 && changeTypes.every(code => code.startsWith('ANNOTATION_'))
    ? 'annotation'
    : 'non-breaking'
}

function mergeDeclarationChanges(changes: readonly JdiffChangeRow[]): JdiffChangeRow {
  if (changes.length === 1) {
    return changes[0]
  }
  const merged = changes.reduce((first, second) => {
    const primary = higherPriority(first.status, second.status, STATUS_PRIORITY) === first.status ? first : second
    const secondary = primary === first ? second : first
    const binaryCompatible = mergeCompatibility(first.binaryCompatible, second.binaryCompatible)
    const sourceCompatible = mergeCompatibility(first.sourceCompatible, second.sourceCompatible)
    const semver = higherPriority(first.semver, second.semver, SEMVER_PRIORITY)
    const deprecated = first.deprecated || second.deprecated ? true : first.deprecated ?? second.deprecated
    return {
      ...mergeDiffRow(secondary, { ...primary, details: undefined }),
      severity: higherPriority(first.severity, second.severity, SEVERITY_PRIORITY),
      changeTypes: [...new Set([...first.changeTypes, ...second.changeTypes])],
      breaking: first.breaking || second.breaking,
      ...(deprecated !== undefined ? { deprecated: deprecated } : {}),
      ...(binaryCompatible !== undefined ? { binaryCompatible: binaryCompatible } : {}),
      ...(sourceCompatible !== undefined ? { sourceCompatible: sourceCompatible } : {}),
      ...(semver !== undefined ? { semver: semver } : {}),
    }
  })
  const details = [...new Set(changes.map(row => row.details?.trim()).filter(Boolean))].join('\n')
  return details ? { ...merged, details: details } : merged
}

function higherPriority<T extends string>(first: T, second: T, priority: Record<string, number>): T
function higherPriority<T extends string>(
  first: T | undefined,
  second: T | undefined,
  priority: Record<string, number>,
): T | undefined
function higherPriority<T extends string>(
  first: T | undefined,
  second: T | undefined,
  priority: Record<string, number>,
): T | undefined {
  if (first === undefined || second === undefined) {
    return first ?? second
  }
  return (priority[second] ?? 0) > (priority[first] ?? 0) ? second : first
}

function mergeCompatibility(first: boolean | undefined, second: boolean | undefined): boolean | undefined {
  return first === false || second === false ? false : first ?? second
}

function toTypeLinkName(link: LibraryTypeLinkDto): string | undefined {
  if (link.classId?.trim()) {
    return link.classId
  }
  if (link.qualifiedName.trim()) {
    return link.qualifiedName
  }
  return undefined
}
