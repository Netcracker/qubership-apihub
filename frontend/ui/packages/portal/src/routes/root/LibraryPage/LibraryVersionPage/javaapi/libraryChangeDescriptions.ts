import type { LibraryChangeDto } from '@portal/entities/libraries'

import {
  getJdiffFieldName,
  isMemberElementType,
  parseJdiffExecutableSignature,
  toReportableLibraryChangeRows,
} from './libraryClassDocument'
import type { LibraryChangeDescription, LibraryClassListItem } from './libraryClassListItem'
import { LIBRARY_CLASS_TYPE_KINDS, splitLibraryClassName } from './libraryClassPresentation'

const ANNOTATION_DEPRECATED_ADDED = 'ANNOTATION_DEPRECATED_ADDED'
const QUALIFIED_JAVA_NAME = /[$_\p{ID_Start}][$_\p{ID_Continue}]*(?:\.[$_\p{ID_Start}][$_\p{ID_Continue}]*)*/gu

// Human-readable lines for the changes of one jdiff element, e.g. `[Removed] method 'getIds()'`.
// japicmp change codes read as `<SUBJECT>_<ACTION>[_<QUALIFIER>]`, e.g. `METHOD_RETURN_TYPE_CHANGED`
// or `METHOD_REMOVED_IN_SUPERCLASS`; a code that does not fit that shape is shown as plain words.

// japicmp names every type kind `CLASS` in its codes, e.g. `CLASS_REMOVED` for an interface
export const JAPICMP_TYPE_CODE_WORD = 'CLASS'

const TYPE_KIND_LABELS: Readonly<Record<LibraryClassListItem['typeKind'], string>> = {
  CLASS: 'class',
  INTERFACE: 'interface',
  ENUM: 'enum',
  ANNOTATION: 'annotation type',
  RECORD: 'record',
}

const ACTION_TITLES: Readonly<Record<string, string>> = {
  ADDED: 'Added',
  REMOVED: 'Removed',
  CHANGED: 'Changed',
}

const STATUS_TITLES: Readonly<Record<string, string>> = {
  NEW: ACTION_TITLES.ADDED,
  REMOVED: ACTION_TITLES.REMOVED,
  MODIFIED: ACTION_TITLES.CHANGED,
}

// codes whose generic reading would be clumsy, e.g. `METHOD_NOW_THROWS_CHECKED_EXCEPTION` as `is now throws checked
// exception`
const SPECIAL_CODE_TITLES: Readonly<Record<string, (subject: string) => string>> = {
  [ANNOTATION_DEPRECATED_ADDED]: subject => `[Deprecated] ${subject}`,
  CLASS_NOW_CHECKED_EXCEPTION: subject => `[${ACTION_TITLES.CHANGED}] ${subject} is now a checked exception`,
  INTERFACE_ADDED: subject => `[${ACTION_TITLES.ADDED}] superinterface of ${subject}`,
  INTERFACE_REMOVED: subject => `[${ACTION_TITLES.REMOVED}] superinterface of ${subject}`,
  METHOD_ABSTRACT_ADDED_IN_IMPLEMENTED_INTERFACE: subject =>
    `[${ACTION_TITLES.ADDED}] abstract method in an implemented interface of ${subject}`,
  METHOD_DEFAULT_ADDED_IN_IMPLEMENTED_INTERFACE: subject =>
    `[${ACTION_TITLES.ADDED}] default method in an implemented interface of ${subject}`,
  METHOD_NOW_THROWS_CHECKED_EXCEPTION: subject =>
    `[${ACTION_TITLES.CHANGED}] ${subject} now throws a checked exception`,
  // japicmp reports it on the class whose superclass gained the abstract method
  METHOD_ABSTRACT_ADDED_IN_SUPERCLASS: subject =>
    `[${ACTION_TITLES.ADDED}] abstract method in the superclass of ${subject}`,
}

type ActionCode = {
  readonly target: string[]
  readonly actionWord: string
  readonly qualifier: string[]
}

export function toLibraryChangeDescriptions(
  className: string,
  changes: readonly LibraryChangeDto[],
): LibraryChangeDescription[] {
  const rows = toReportableLibraryChangeRows(changes).filter(({ row }) => row.className === className)
  return rows.flatMap(({ row, methodId }) => {
    const isMember = isMemberElementType(row.elementType)
    const member = row.member?.trim() ||
      (row.elementType === 'METHOD' || row.elementType === 'CONSTRUCTOR' ? methodId?.trim() : undefined)
    const [subject, kind] = describeSubject(row.className, row.elementType, member, row.name)
    return describeJavaApiElementChanges(row.status, row.changeTypes, subject, kind, row.details)
      .map(description => ({
        severity: row.severity,
        description: description,
        typeChange: isMember ? undefined : true,
      }))
  })
}

/**
 * Describes the changes of one element.
 *
 * @param subject  the element as a reader names it, e.g. `method 'getIds()'`
 * @param kindWord the code word of the element kind, e.g. `METHOD` or `CLASS`
 */
export function describeJavaApiElementChanges(
  status: string,
  changeTypes: readonly string[],
  subject: string,
  kindWord: string,
  details?: string,
): string[] {
  if (changeTypes.length === 0) {
    const title = Object.hasOwn(STATUS_TITLES, status) ? STATUS_TITLES[status] : undefined
    const trimmedDetails = details?.trim()
    const descriptionDetails = status === 'MODIFIED' && trimmedDetails ? ` (${trimmedDetails})` : ''
    return title ? [`[${title}] ${subject}${descriptionDetails}`] : []
  }
  return changeTypes.map(code => describeChangeCode(code, subject, kindWord))
}

function describeChangeCode(code: string, subject: string, kindWord: string): string {
  const special = Object.hasOwn(SPECIAL_CODE_TITLES, code) ? SPECIAL_CODE_TITLES[code] : undefined
  if (special) {
    return special(subject)
  }
  const words = code.split('_')
  const state = findStateAfterNow(words)
  if (state) {
    return `[${ACTION_TITLES.CHANGED}] ${subject} is now ${toPhrase(state)}`
  }
  const actionCode = splitAtActionWord(words)
  if (!actionCode) {
    return `[${ACTION_TITLES.CHANGED}] ${subject}: ${toPhrase(withoutKindWord(words, kindWord))}`
  }
  const { target, actionWord, qualifier } = actionCode
  const object = describeTarget(target, kindWord, subject)
  return `[${ACTION_TITLES[actionWord]}] ${object}${describeQualifier(qualifier)}`
}

// `CLASS_NOW_ABSTRACT` -> ['ABSTRACT']; undefined when no subject word comes before `NOW`
function findStateAfterNow(words: readonly string[]): string[] | undefined {
  const nowIndex = words.indexOf('NOW')
  return nowIndex > 0 ? words.slice(nowIndex + 1) : undefined
}

// `METHOD_REMOVED_IN_SUPERCLASS` -> { target: ['METHOD'], actionWord: 'REMOVED', qualifier: ['IN', 'SUPERCLASS'] }
// undefined when no subject word comes before the action word
function splitAtActionWord(words: readonly string[]): ActionCode | undefined {
  const actionIndex = words.findIndex(word => Object.hasOwn(ACTION_TITLES, word))
  if (actionIndex <= 0) {
    return undefined
  }
  return {
    target: words.slice(0, actionIndex),
    actionWord: words[actionIndex],
    qualifier: words.slice(actionIndex + 1),
  }
}

// `METHOD_REMOVED` names the element itself; `METHOD_RETURN_TYPE_CHANGED` names a part of it:
// ['METHOD'] -> `method 'getIds()'`, ['METHOD', 'RETURN', 'TYPE'] -> `return type of method 'getIds()'`
function describeTarget(target: readonly string[], kindWord: string, subject: string): string {
  const part = withoutKindWord(target, kindWord)
  return part.length > 0 ? `${toPhrase(part)} of ${subject}` : subject
}

// omit the kind prefix, e.g. ['FIELD', 'LESS', 'ACCESSIBLE'] -> ['LESS', 'ACCESSIBLE'] for `FIELD`
function withoutKindWord(words: readonly string[], kindWord: string): readonly string[] {
  return words[0] === kindWord ? words.slice(1) : words
}

// ['IN', 'SUPERCLASS'] -> ` in superclass`; [] -> ``
function describeQualifier(qualifier: readonly string[]): string {
  return qualifier.length > 0 ? ` ${toPhrase(qualifier)}` : ''
}

function toPhrase(words: readonly string[]): string {
  return words.join(' ').toLowerCase()
}

function describeSubject(
  className: string,
  elementType: string,
  member?: string,
  fieldName?: string,
): [string, string] {
  if (elementType === 'FIELD') {
    const name = getJdiffFieldName({ name: fieldName, member: member })
    return [name ? `field '${name}'` : 'field', elementType]
  }
  if (elementType === 'METHOD' || elementType === 'CONSTRUCTOR') {
    const kind = elementType === 'CONSTRUCTOR' ? 'constructor' : 'method'
    if (!member) {
      return [kind, elementType]
    }
    const { name, parameters } = parseJdiffExecutableSignature(member)
    const parameterNames = splitParameterTypes(parameters).map(toSimpleTypeName)
    return [`${kind} '${toSimpleTypeName(name)}(${parameterNames.join(', ')})'`, elementType]
  }
  const typeKind = Object.values(LIBRARY_CLASS_TYPE_KINDS).find(kind => kind === elementType) ?? 'CLASS'
  return [`${TYPE_KIND_LABELS[typeKind]} '${splitLibraryClassName(className).displayName}'`, JAPICMP_TYPE_CODE_WORD]
}

function toSimpleTypeName(type: string): string {
  return type.replace(QUALIFIED_JAVA_NAME, name => splitLibraryClassName(name).displayName)
}

function splitParameterTypes(parameters: string): string[] {
  if (!parameters) {
    return []
  }
  const types: string[] = []
  let depth = 0
  let start = 0
  for (let index = 0; index < parameters.length; index++) {
    const character = parameters[index]
    if (character === '<') {
      depth++
    } else if (character === '>' && depth > 0) {
      depth--
    } else if (character === ',' && depth === 0) {
      types.push(parameters.slice(start, index).trim())
      start = index + 1
    }
  }
  types.push(parameters.slice(start).trim())
  return types
}
