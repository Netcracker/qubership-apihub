import type { BuildingServiceLogger } from '../../../loggers'
import type { JavaApiChangeDescription, JavaApiClassListItem } from '../../../model/javaapi/class-list/class-list-item'
import {
  JavaApiChangeSeverities,
  type JavaApiChangeSeverity,
  type JavaApiClassNodeValue,
  type JavaApiCompatibility,
  JavaApiMemberKinds,
  type JavaApiMemberNodeValue,
  type JavaApiSection,
  JavaApiSections,
  JavaApiTypeKinds,
} from '../../../model/javaapi/tree/node-value'
import { isJavaApiChangeSeverity, isJavaApiTypeKind, isJdiffStatus } from '../../../shared/javaapi/guards'
import { parseJavaExecutableSignature, parseJavaFieldSignature } from '../../../shared/javaapi/member-signatures'
import { toJavaDisplayName, toJavaEnclosingClassName, toJavaPackageName } from '../../../shared/javaapi/type-names'
import type { ClassKey } from '../../../shared/javaapi/types/class-key'
import { JdiffMemberElementTypes } from '../../../shared/javaapi/types/jdiff-member-element-type'
import type { JdiffStatus } from '../../../shared/javaapi/types/jdiff-status'
import { isArray, isObject, isString } from '../../../utilities'
import { JdiffElementHelper } from './jdiff-element-helper'

/* One element row of a jdiff document */
type JdiffElement = {
  className: string
  elementType: string
  member?: string
  name?: unknown
  type?: unknown
  enumConstant?: unknown
  status: JdiffStatus
  changeTypes: string[]
  details?: string
  // Preserve service severity for synthesized nested-class summary rows without change types or details.
  severity?: JavaApiChangeSeverity
  binaryCompatible?: boolean
  sourceCompatible?: boolean
  breaking: boolean
  semver?: string
  modifiers?: unknown
  superclass?: unknown
  interfaces?: unknown
  deprecated?: boolean
}

/* A single class cut out of a jdiff document, members grouped by Javadoc section */
export type JavaApiClassOrientedSpec = {
  readonly classValue: JavaApiClassNodeValue
  readonly sections: ReadonlyMap<JavaApiSection, readonly JavaApiMemberNodeValue[]>
}

type JdiffContext = {
  readonly elementsByClass: ReadonlyMap<string, JdiffElement[]>
  readonly typeRows: ReadonlyMap<string, JdiffElement>
  readonly nestedByEnclosing: ReadonlyMap<string, ReadonlySet<string>>
}

const ANNOTATION_CHANGE_TYPE_PREFIX = 'ANNOTATION_'
export const JAVA_API_LOG_PREFIX = '[Java API]'

export class JavaApiSpecTransformer {
  constructor(private readonly logger: BuildingServiceLogger) {
  }

  public transformSourceToClassOrientedSpec(source: unknown, classKey: ClassKey): JavaApiClassOrientedSpec | null {
    const context = this.createContext(source)
    if (!context) {
      return null
    }
    if (!context.elementsByClass.has(classKey.className)) {
      this.logger.warn(`${JAVA_API_LOG_PREFIX} Class ${classKey.className} is not in the source`)
      return null
    }
    return this.buildClassSpec(classKey.className, context)
  }

  // classes ordered by package and then by name, with their own raw rows
  public transformSourceToClassList(source: unknown): JavaApiClassListItem[] {
    const context = this.createContext(source)
    if (!context) {
      return []
    }
    return [...context.elementsByClass.entries()]
      .map(([className, elements]): JavaApiClassListItem => {
        const typeRow = context.typeRows.get(className)
        const memberKindCounts = JdiffElementHelper.countMemberKinds(elements)
        return {
          className,
          displayName: toJavaDisplayName(className),
          packageName: toJavaPackageName(className),
          typeKind: JdiffElementHelper.toJavaApiTypeKind(typeRow?.elementType),
          modifiers: JdiffElementHelper.normalizeModifiers(typeRow?.modifiers),
          deprecated: typeRow?.deprecated === true,
          memberCount: Object.values(memberKindCounts).reduce((sum, count) => sum + count, 0),
          memberKindCounts,
          changeCounts: this.countChanges(elements),
          compatibility: this.toClassCompatibility(typeRow),
          changeAction: JdiffElementHelper.toJavaApiChangeAction(typeRow, elements),
          changes: this.describeChanges(className, typeRow, elements),
          elements,
        }
      })
      .sort(JdiffElementHelper.compareClassListItems)
  }

  private describeChanges(
    className: string,
    typeRow: JdiffElement | undefined,
    elements: readonly JdiffElement[],
  ): JavaApiChangeDescription[] {
    const ordered = JdiffElementHelper.orderTypeRowFirst(typeRow, elements)
    return ordered.flatMap(element => {
      const severity = this.toSeverity(element)
      if (!severity) {
        return []
      }
      return JdiffElementHelper.describeChanges(className, element, severity, element === typeRow)
    })
  }

  private toClassCompatibility(typeRow: JdiffElement | undefined): JavaApiCompatibility | undefined {
    return typeRow ? this.toCompatibility(typeRow) : undefined
  }

  // Count jdiff rows by severity so the counters agree with the highlighted rows.
  private countChanges(elements: readonly JdiffElement[]): Record<JavaApiChangeSeverity, number> {
    const counts = JdiffElementHelper.createChangeCounts()
    elements.forEach(element => {
      const severity = this.toSeverity(element)
      severity && counts[severity]++
    })
    return counts
  }

  private createContext(source: unknown): JdiffContext | null {
    const elements = this.collectElements(source)
    if (elements.length === 0) {
      this.logger.warn(`${JAVA_API_LOG_PREFIX} The source has no jdiff elements`)
      return null
    }
    const elementsByClass = new Map<string, JdiffElement[]>()
    const typeRows = new Map<string, JdiffElement>()
    const nestedByEnclosing = new Map<string, Set<string>>()
    elements.forEach(element => {
      const { className } = element
      const classElements = elementsByClass.get(className)
      if (classElements) {
        classElements.push(element)
      } else {
        elementsByClass.set(className, [element])
      }
      isJavaApiTypeKind(element.elementType) && typeRows.set(className, element)
      const enclosingClassName = toJavaEnclosingClassName(className)
      if (enclosingClassName) {
        nestedByEnclosing.set(
          enclosingClassName,
          (nestedByEnclosing.get(enclosingClassName) ?? new Set()).add(className),
        )
      }
    })
    return { elementsByClass, typeRows, nestedByEnclosing }
  }

  private buildClassSpec(className: string, context: JdiffContext): JavaApiClassOrientedSpec {
    const { elementsByClass, typeRows, nestedByEnclosing } = context
    const typeRow = typeRows.get(className)
    const typeKind = JdiffElementHelper.toJavaApiTypeKind(typeRow?.elementType)
    const superclass = typeRow?.superclass
    const interfaces = typeRow?.interfaces
    const classValue: JavaApiClassNodeValue = {
      className,
      packageName: toJavaPackageName(className),
      displayName: toJavaDisplayName(className),
      typeKind,
      enclosingClassName: toJavaEnclosingClassName(className),
      modifiers: JdiffElementHelper.normalizeModifiers(typeRow?.modifiers),
      superclass: isString(superclass) && superclass.trim().length > 0 ? superclass : undefined,
      interfaces: isArray(interfaces)
        ? [...new Set(interfaces.filter((item): item is string => isString(item) && item.trim().length > 0))]
        : [],
      deprecated: typeRow?.deprecated === true,
      compatibility: typeRow ? this.toCompatibility(typeRow) : undefined,
    }

    const sections = new Map<JavaApiSection, JavaApiMemberNodeValue[]>()
    const add = (section: JavaApiSection, member: JavaApiMemberNodeValue): void => {
      const members = sections.get(section)
      if (members) {
        members.push(member)
      } else {
        sections.set(section, [member])
      }
    }

    nestedByEnclosing.get(className)?.forEach(nestedClassName => {
      const nestedTypeRow = typeRows.get(nestedClassName)
      add(JavaApiSections.NESTED_CLASSES, {
        memberKind: JavaApiMemberKinds.NESTED_CLASS,
        signature: nestedClassName,
        name: toJavaDisplayName(nestedClassName),
        className: nestedClassName,
        typeKind: JdiffElementHelper.toJavaApiTypeKind(nestedTypeRow?.elementType),
        modifiers: JdiffElementHelper.normalizeModifiers(nestedTypeRow?.modifiers),
        deprecated: nestedTypeRow?.deprecated === true,
        compatibility: nestedTypeRow ? this.toCompatibility(nestedTypeRow) : undefined,
      })
    })

    elementsByClass.get(className)?.forEach(element => {
      if (!element.member) {
        return
      }
      switch (element.elementType) {
        case JdiffMemberElementTypes.FIELD: {
          const field = this.parseField(element)
          const isEnumConstant = typeof element.enumConstant === 'boolean'
            ? element.enumConstant
            : typeKind === JavaApiTypeKinds.ENUM && field.type === className
          add(
            isEnumConstant ? JavaApiSections.ENUM_CONSTANTS : JavaApiSections.FIELDS,
            isEnumConstant ? { ...field, memberKind: JavaApiMemberKinds.ENUM_CONSTANT, type: undefined } : field,
          )
          break
        }
        case JdiffMemberElementTypes.CONSTRUCTOR:
          add(JavaApiSections.CONSTRUCTORS, this.parseExecutable(element))
          break
        case JdiffMemberElementTypes.METHOD:
          add(JavaApiSections.METHODS, this.parseExecutable(element))
          break
      }
    })

    sections.forEach(members => members.sort(JavaApiSpecTransformer.compareMembers))

    return { classValue, sections }
  }

  private collectElements(source: unknown): JdiffElement[] {
    if (!isObject(source) || !isArray(source.artifacts)) {
      return []
    }
    return source.artifacts.flatMap((artifact: unknown) => {
      if (!isObject(artifact) || !isArray(artifact.changes)) {
        return []
      }
      return artifact.changes.flatMap((element: unknown, index) => {
        if (!JavaApiSpecTransformer.isJdiffElement(element)) {
          this.logger.warn(
            `${JAVA_API_LOG_PREFIX} Dropped invalid jdiff element at changes[${index}]: `
            + 'className must be non-empty, elementType must be a string, and status must be recognized',
          )
          return []
        }
        return [JavaApiSpecTransformer.normalizeJdiffElement(element)]
      })
    })
  }

  private toCompatibility(element: JdiffElement): JavaApiCompatibility {
    return {
      status: element.status,
      binaryCompatible: element.binaryCompatible,
      sourceCompatible: element.sourceCompatible,
      breaking: element.breaking,
      semver: element.semver,
      changeTypes: element.changeTypes,
      details: element.details,
      severity: this.toSeverity(element),
    }
  }

  private toSeverity(element: JdiffElement): JavaApiChangeSeverity | undefined {
    if (element.severity !== undefined) {
      return element.severity
    }
    if (
      !JdiffElementHelper.isJdiffChangeReportable(element.status, element.changeTypes)
      || JdiffElementHelper.isInheritedTypeChange(element)
    ) {
      return undefined
    }
    if (element.breaking) {
      return JavaApiChangeSeverities.BREAKING
    }
    const { changeTypes } = element
    if (changeTypes.length > 0 && changeTypes.every(code => code.startsWith(ANNOTATION_CHANGE_TYPE_PREFIX))) {
      return JavaApiChangeSeverities.ANNOTATION
    }
    return JavaApiChangeSeverities.NON_BREAKING
  }

  private parseField(element: JdiffElement): JavaApiMemberNodeValue {
    const member = element.member!
    const { name, type } = parseJavaFieldSignature(member)
    return {
      memberKind: JavaApiMemberKinds.FIELD,
      signature: member,
      name: JdiffElementHelper.resolveFieldName(element, name),
      type: isString(element.type) && element.type.trim().length > 0 ? element.type : type,
      modifiers: JdiffElementHelper.normalizeModifiers(element.modifiers),
      deprecated: element.deprecated === true,
      compatibility: this.toCompatibility(element),
    }
  }

  private parseExecutable(element: JdiffElement): JavaApiMemberNodeValue {
    const member = element.member!
    const { returnType, name, parameterTypes } = parseJavaExecutableSignature(member)
    const isConstructor = element.elementType === JdiffMemberElementTypes.CONSTRUCTOR
    return {
      memberKind: isConstructor ? JavaApiMemberKinds.CONSTRUCTOR : JavaApiMemberKinds.METHOD,
      signature: member,
      name,
      type: returnType,
      parameterTypes,
      modifiers: JdiffElementHelper.normalizeModifiers(element.modifiers),
      deprecated: element.deprecated === true,
      compatibility: this.toCompatibility(element),
    }
  }

  private static isJdiffElement(value: unknown): value is JdiffRawElement {
    return isObject(value)
      && isString(value.className)
      && value.className.trim().length > 0
      && isString(value.elementType)
      && isJdiffStatus(value.status)
  }

  private static normalizeJdiffElement(element: JdiffRawElement): JdiffElement {
    return {
      ...element,
      changeTypes: isArray(element.changeTypes) ? element.changeTypes.filter(isString) : [],
      member: isString(element.member) ? element.member : undefined,
      severity: isJavaApiChangeSeverity(element.severity) ? element.severity : undefined,
      breaking: element.breaking === true,
      binaryCompatible: typeof element.binaryCompatible === 'boolean' ? element.binaryCompatible : undefined,
      sourceCompatible: typeof element.sourceCompatible === 'boolean' ? element.sourceCompatible : undefined,
      details: isString(element.details) ? element.details : undefined,
      semver: isString(element.semver) ? element.semver : undefined,
      deprecated: element.deprecated === true,
    }
  }

  private static compareMembers(a: JavaApiMemberNodeValue, b: JavaApiMemberNodeValue): number {
    return a.name.localeCompare(b.name, 'en')
      || (a.parameterTypes ?? []).join().localeCompare((b.parameterTypes ?? []).join(), 'en')
      || a.signature.localeCompare(b.signature, 'en')
  }

}

type JdiffRawElement = Record<PropertyKey, unknown> & {
  className: string
  elementType: string
  status: JdiffStatus
}
