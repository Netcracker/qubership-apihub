import {
  type JavaApiChangeAction,
  type JavaApiChangeDescription,
  JavaApiChangeActions,
  type JavaApiClassListItem,
  type JavaApiMemberCountKind,
} from '../../../model/javaapi/class-list/class-list-item'
import {
  JAVA_API_MEMBER_KIND_TITLES,
  JAVA_API_TYPE_KIND_TITLES,
  JavaApiChangeSeverities,
  type JavaApiChangeSeverity,
  JavaApiMemberKinds,
  type JavaApiTypeKind,
  JavaApiTypeKinds,
} from '../../../model/javaapi/tree/node-value'
import { describeJavaApiElementChanges, JAPICMP_TYPE_CODE_WORD } from '../../../shared/javaapi/change-descriptions'
import { isJavaApiMemberCountKind, isJavaApiModifier, isJavaApiTypeKind } from '../../../shared/javaapi/guards'
import { parseJavaExecutableSignature, parseJavaFieldSignature } from '../../../shared/javaapi/member-signatures'
import { toJavaDisplayName, toJavaSimpleTypeName } from '../../../shared/javaapi/type-names'
import { JdiffMemberElementTypes } from '../../../shared/javaapi/types/jdiff-member-element-type'
import { JdiffStatuses } from '../../../shared/javaapi/types/jdiff-status'
import type { JavaApiModifier } from '../../../shared/javaapi/types/modifier'
import { isArray, isString } from '../../../utilities'

// the jdiff row fields the helpers read
export type JdiffElementFields = {
  readonly elementType: string
  readonly member?: string
  readonly name?: unknown
  readonly status?: string
  readonly changeTypes?: readonly string[]
  readonly details?: string
}

export class JdiffElementHelper {
  public static normalizeModifiers(value: unknown): readonly JavaApiModifier[] {
    return isArray(value) ? [...new Set(value.filter(isJavaApiModifier))] : []
  }

  public static resolveFieldName(element: JdiffElementFields, parsedName: string): string {
    return isString(element.name) && element.name.trim().length > 0 ? element.name : parsedName
  }

  public static describeChanges(
    className: string,
    element: JdiffElementFields,
    severity: JavaApiChangeSeverity,
    typeChange: boolean,
  ): JavaApiChangeDescription[] {
    const [subject, kindWord] = JdiffElementHelper.describeJdiffSubject(className, element)
    return describeJavaApiElementChanges(
      element.status ?? '', element.changeTypes ?? [], subject, kindWord, element.details,
    ).map(description => ({ severity, description, typeChange: typeChange ? true : undefined }))
  }

  public static toJavaApiTypeKind(elementType: string | undefined): JavaApiTypeKind {
    return isJavaApiTypeKind(elementType) ? elementType : JavaApiTypeKinds.CLASS
  }

  public static countMemberKinds(elements: readonly JdiffElementFields[]): Record<JavaApiMemberCountKind, number> {
    const counts: Record<JavaApiMemberCountKind, number> = {
      [JdiffMemberElementTypes.FIELD]: 0,
      [JdiffMemberElementTypes.CONSTRUCTOR]: 0,
      [JdiffMemberElementTypes.METHOD]: 0,
    }
    elements.forEach(element => {
      if (element.member && isJavaApiMemberCountKind(element.elementType)) {
        counts[element.elementType]++
      }
    })
    return counts
  }

  public static createChangeCounts(): Record<JavaApiChangeSeverity, number> {
    return {
      [JavaApiChangeSeverities.BREAKING]: 0,
      [JavaApiChangeSeverities.NON_BREAKING]: 0,
      [JavaApiChangeSeverities.ANNOTATION]: 0,
    }
  }

  public static isJdiffChangeReportable(status: string | undefined, changeTypes: readonly string[]): boolean {
    return status !== JdiffStatuses.UNCHANGED || changeTypes.length > 0
  }

  // jdiff marks a type MODIFIED whenever one of its members changes; such a row says nothing about the
  // type itself, so it is neither highlighted nor counted, and only the member rows carry the change;
  // libraries-backend still counts such rows (backend question 21)
  public static isInheritedTypeChange(element: JdiffElementFields): boolean {
    return !element.member
      && element.status === JdiffStatuses.MODIFIED
      && (element.changeTypes ?? []).length === 0
      && !element.details
  }

  public static toJavaApiChangeAction(
    typeRow: JdiffElementFields | undefined,
    elements: readonly JdiffElementFields[],
  ): JavaApiChangeAction | undefined {
    if (typeRow?.status === JdiffStatuses.NEW) {
      return JavaApiChangeActions.ADDED
    }
    if (typeRow?.status === JdiffStatuses.REMOVED) {
      return JavaApiChangeActions.REMOVED
    }
    return elements.some(element => JdiffElementHelper.isJdiffChangeReportable(element.status, element.changeTypes ?? []))
      ? JavaApiChangeActions.CHANGED
      : undefined
  }

  // `method 'getIds(String)'` with simple type names, and the code word of its kind
  public static describeJdiffSubject(className: string, element: JdiffElementFields): [string, string] {
    const member = element.member
    if (!member) {
      const kindTitle = JAVA_API_TYPE_KIND_TITLES[JdiffElementHelper.toJavaApiTypeKind(element.elementType)].toLowerCase()
      return [
        `${kindTitle} '${toJavaDisplayName(className)}'`,
        JAPICMP_TYPE_CODE_WORD,
      ]
    }
    if (element.elementType === JdiffMemberElementTypes.FIELD) {
      const fieldTitle = JAVA_API_MEMBER_KIND_TITLES[JavaApiMemberKinds.FIELD].toLowerCase()
      const name = JdiffElementHelper.resolveFieldName(element, parseJavaFieldSignature(member).name)
      return [`${fieldTitle} '${name}'`, JdiffMemberElementTypes.FIELD]
    }
    const { name, parameterTypes } = parseJavaExecutableSignature(member)
    const kind = element.elementType === JdiffMemberElementTypes.CONSTRUCTOR
      ? JavaApiMemberKinds.CONSTRUCTOR
      : JavaApiMemberKinds.METHOD
    const kindTitle = JAVA_API_MEMBER_KIND_TITLES[kind].toLowerCase()
    const parameters = parameterTypes.map(toJavaSimpleTypeName).join(', ')
    return [`${kindTitle} '${toJavaSimpleTypeName(name)}(${parameters})'`, element.elementType]
  }

  public static orderTypeRowFirst<T>(typeRow: T | undefined, elements: readonly T[]): readonly T[] {
    return typeRow ? [typeRow, ...elements.filter(element => element !== typeRow)] : elements
  }

  public static compareClassListItems(a: JavaApiClassListItem, b: JavaApiClassListItem): number {
    return a.packageName.localeCompare(b.packageName) || a.displayName.localeCompare(b.displayName)
  }
}
