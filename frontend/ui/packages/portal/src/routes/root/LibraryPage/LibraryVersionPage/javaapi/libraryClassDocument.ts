import {
  type JavaApiClassListItem,
  type JavaApiTypeKind,
} from '@netcracker/qubership-apihub-api-doc-viewer'

import type {
  JavaModifier,
  LibraryChangeDto,
  LibraryClassDetailsDto,
  LibraryClassDto,
  LibraryFieldDto,
  LibraryJavaApiDocumentDto,
  LibraryMethodDto,
  LibraryNestedClassChangeDto,
  LibraryTypeLinkDto,
} from '@portal/entities/libraries'

import { LIBRARY_CLASS_TYPE_KINDS, splitLibraryClassName } from './libraryClassPresentation'

type JdiffTypeRef = Readonly<{
  qualifiedName: string
  className?: string
  typeKind?: JavaApiTypeKind
}>

type JdiffRow = Readonly<{
  className: string
  elementType: string
  status: string
  member?: string
  name?: string
  type?: string
  enumConstant?: boolean
  changeTypes: readonly string[]
  details?: string
  breaking: boolean
  severity?: LibraryNestedClassChangeDto['severity']
  binaryCompatible?: boolean
  sourceCompatible?: boolean
  semver?: string
  modifiers?: readonly JavaModifier[]
  superclass?: string
  interfaces?: readonly string[]
  deprecated?: boolean
}>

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
  const references = new Map<string, JdiffTypeRef>()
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
    if (!ref.classId?.trim() || !ref.qualifiedName.trim()) {
      return
    }
    if (ref.classId === details.classId) {
      return
    }
    const existing = references.get(ref.classId)
    const typeKind = existing?.typeKind ?? (ref.kind !== undefined ? LIBRARY_CLASS_TYPE_KINDS[ref.kind] : undefined)
    references.set(ref.classId, {
      qualifiedName: existing?.qualifiedName ?? ref.qualifiedName,
      className: ref.classId,
      ...(typeKind !== undefined ? { typeKind: typeKind } : {}),
    })
  })
  return [...references.values()]
}

// The same rule as toJavaEnclosingClassName in next-data-model, which names the enclosing class in the header.
// A top-level class with `$` in its name still gets a link to a class that does not exist, as the header names one.
function toEnclosingClassId(classId: string): string | undefined {
  const separator = classId.lastIndexOf('$')
  return separator > 0 && classId[separator - 1] !== '.' ? classId.slice(0, separator) : undefined
}

export function toLibraryClassListItems(classes: readonly LibraryClassDto[]): JavaApiClassListItem[] {
  return classes.map(cls => ({
    className: cls.classId,
    ...splitLibraryClassName(cls.classId),
    typeKind: LIBRARY_CLASS_TYPE_KINDS[cls.kind],
    modifiers: cls.modifiers,
    deprecated: cls.deprecated,
    memberKindCounts: { FIELD: cls.fieldCount, CONSTRUCTOR: cls.constructorCount, METHOD: cls.methodCount },
    memberCount: cls.fieldCount + cls.constructorCount + cls.methodCount,
    changeCounts: { breaking: 0, 'non-breaking': 0, annotation: 0 },
    changes: [],
    elements: [],
  }))
}

export function toDiffRows(
  current: LibraryClassDetailsDto | undefined,
  changes: readonly LibraryChangeDto[],
  nestedChanges: readonly LibraryNestedClassChangeDto[] = [],
): JdiffRow[] {
  const rows = current ? [toJdiffTypeRow(current), ...toJdiffClassMemberRows(current)] : []
  const inventoryByKey = new Map(rows.map(row => [toJdiffRowKey(row), row]))
  const indices = new Map(rows.map((row, index) => [toJdiffRowKey(row), index]))
  changes.forEach(change => {
    const row = toJdiffChangeRow(change)
    const key = toJdiffRowKey(row)
    const index = indices.get(key)
    if (index === undefined) {
      indices.set(key, rows.length)
      rows.push(row)
    } else {
      const inventoryRow = inventoryByKey.get(key)
      rows[index] = row.status === 'REMOVED' || !inventoryRow ? row : mergeDiffRow(inventoryRow, row)
    }
  })
  // Without class details and without a class row, the change rows' kind is all the page knows about the class
  if (!current) {
    const change = changes.find(change => change.kind && Object.hasOwn(LIBRARY_CLASS_TYPE_KINDS, change.kind))
    if (change) {
      const elementType = LIBRARY_CLASS_TYPE_KINDS[change.kind as LibraryClassDto['kind']]
      const row: JdiffRow = {
        className: change.classId,
        elementType: elementType,
        status: 'UNCHANGED',
        changeTypes: [],
        breaking: false,
      }
      const key = toJdiffRowKey(row)
      if (!indices.has(key)) {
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
    if (indices.has(key)) {
      return
    }
    indices.set(key, rows.length)
    rows.push(row)
  })
  return rows
}

export function toJdiffChangeRow(row: LibraryChangeDto): JdiffRow {
  const changeTypes = row.details.changeTypes ?? []
  const kind = Object.entries(LIBRARY_CLASS_TYPE_KINDS).find(([kind]) => kind === row.kind)?.[1]
  const elementType = !row.details.member && row.details.elementType === 'CLASS' && kind
    ? kind
    : row.details.elementType
  return {
    ...row.details,
    elementType: elementType,
    className: row.classId,
    status: row.details.status ?? CHANGE_TYPE_STATUSES[row.changeType],
    changeTypes: row.changeType === 'deprecated' && changeTypes.length === 0
      ? ['ANNOTATION_DEPRECATED_ADDED']
      : changeTypes,
    breaking: row.severity === 'breaking',
    severity: row.severity,
  }
}

export function toJavaApiDocument(
  rows: readonly JdiffRow[],
  typeRefs?: readonly JdiffTypeRef[],
): LibraryJavaApiDocumentDto {
  return { artifacts: [{ changes: rows }], ...(typeRefs?.length ? { typeRefs: typeRefs } : {}) }
}

// a method keeps its key when only its return type changes: the backend's methodId uses the same erasure
function toJdiffRowKey(row: JdiffRow): string {
  if (row.elementType === 'METHOD' || row.elementType === 'CONSTRUCTOR') {
    return `${row.className}\0${erasedMethodId(row.member ?? '')}`
  }
  if (row.elementType === 'FIELD') {
    return `${row.className}\0FIELD\0${extractFieldName(row)}`
  }
  return `${row.className}\0TYPE`
}

function extractFieldName(row: JdiffRow): string {
  if (row.name?.trim()) {
    return row.name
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
  const type = incoming.type?.trim() ? incoming.type : (incoming.member === existing.member ? existing.type : undefined)
  const enumConstant = incoming.enumConstant ?? existing.enumConstant
  return {
    className: incoming.className,
    elementType: elementType,
    status: incoming.status,
    changeTypes: incoming.changeTypes,
    breaking: incoming.breaking,
    ...(incoming.member !== undefined ? { member: incoming.member } : {}),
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

function erasedMethodId(member: string): string {
  const openParen = member.indexOf('(')
  if (openParen < 0) {
    return member
  }
  const head = member.slice(0, openParen)
  return head.slice(head.lastIndexOf(' ') + 1) + member.slice(openParen)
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
