import type { BuildingServiceLogger } from '../../../loggers'
import {
  JavaApiChangeSeverities,
  type JavaApiChangeSeverity,
  type JavaApiClassNodeValue,
  type JavaApiCompatibility,
  JavaApiMemberKinds,
  type JavaApiMemberNodeValue,
  type JavaApiSection,
  JavaApiSections,
  type JavaApiTypeKind,
  JavaApiTypeKinds,
} from '../../../model/javaapi/tree/node-value'
import {
  isJavaApiChangeSeverity,
  isJavaApiModifier,
  isJavaApiTypeKind,
  isJdiffStatus,
} from '../../../shared/javaapi/guards/jdiff'
import { JdiffChanges } from '../../../shared/javaapi/jdiff-changes'
import { JavaMemberSignatures } from '../../../shared/javaapi/member-signatures'
import { JavaTypeNames } from '../../../shared/javaapi/type-names'
import type { ClassKey } from '../../../shared/javaapi/types/class-key'
import { JdiffMemberElementTypes } from '../../../shared/javaapi/types/jdiff-member-element-type'
import { type JdiffStatus, JdiffStatuses } from '../../../shared/javaapi/types/jdiff-status'
import type { JavaApiModifier } from '../../../shared/javaapi/types/modifier'
import { isArray, isObject, isString } from '../../../utilities'

type JdiffRawElement = Record<PropertyKey, unknown> & {
  className: string
  elementType: string
  status: JdiffStatus
}

/* One element row of a jdiff document */
type JdiffElement = {
  className: string
  elementType: string
  member?: string
  name?: string
  type?: string
  enumConstant?: boolean
  status: JdiffStatus
  changeTypes: string[]
  details?: string
  // Preserve service severity for synthesized nested-class summary rows without change types or details.
  severity?: JavaApiChangeSeverity
  binaryCompatible?: boolean
  sourceCompatible?: boolean
  breaking: boolean
  semver?: string
  modifiers: readonly JavaApiModifier[]
  superclass?: string
  interfaces: readonly string[]
  deprecated: boolean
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

  private createContext(source: unknown): JdiffContext | null {
    const elementsByClass = new Map<string, JdiffElement[]>()
    const typeRows = new Map<string, JdiffElement>()
    const nestedByEnclosing = new Map<string, Set<string>>()
    for (const { element: raw, index } of JdiffChanges.read(source)) {
      if (!JavaApiSpecTransformer.isJdiffElement(raw)) {
        this.logger.warn(
          `${JAVA_API_LOG_PREFIX} Dropped invalid jdiff element at changes[${index}]: `
          + 'className must be non-empty, elementType must be a string, and status must be recognized',
        )
        continue
      }
      const element = JavaApiSpecTransformer.normalizeJdiffElement(raw)
      const { className } = element
      const classElements = elementsByClass.get(className)
      if (classElements) {
        classElements.push(element)
      } else {
        elementsByClass.set(className, [element])
      }
      if (!element.member && isJavaApiTypeKind(element.elementType)) {
        typeRows.set(className, element)
      }
      const enclosingClassName = JavaTypeNames.toJavaEnclosingClassName(className)
      if (enclosingClassName) {
        nestedByEnclosing.set(
          enclosingClassName,
          (nestedByEnclosing.get(enclosingClassName) ?? new Set()).add(className),
        )
      }
    }
    if (elementsByClass.size === 0) {
      this.logger.warn(`${JAVA_API_LOG_PREFIX} The source has no jdiff elements`)
      return null
    }
    return { elementsByClass, typeRows, nestedByEnclosing }
  }

  private buildClassSpec(className: string, context: JdiffContext): JavaApiClassOrientedSpec {
    const { elementsByClass, typeRows, nestedByEnclosing } = context
    const typeRow = typeRows.get(className)
    const typeKind = JavaApiSpecTransformer.toJavaApiTypeKind(typeRow?.elementType)
    const classValue: JavaApiClassNodeValue = {
      className,
      packageName: JavaTypeNames.toJavaPackageName(className),
      displayName: JavaTypeNames.toJavaDisplayName(className),
      typeKind,
      enclosingClassName: JavaTypeNames.toJavaEnclosingClassName(className),
      modifiers: typeRow?.modifiers ?? [],
      superclass: typeRow?.superclass,
      interfaces: typeRow?.interfaces ?? [],
      deprecated: typeRow?.deprecated ?? false,
      compatibility: typeRow ? JavaApiSpecTransformer.toCompatibility(typeRow) : undefined,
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
        name: JavaTypeNames.toJavaDisplayName(nestedClassName),
        className: nestedClassName,
        typeKind: JavaApiSpecTransformer.toJavaApiTypeKind(nestedTypeRow?.elementType),
        modifiers: nestedTypeRow?.modifiers ?? [],
        deprecated: nestedTypeRow?.deprecated ?? false,
        compatibility: nestedTypeRow ? JavaApiSpecTransformer.toCompatibility(nestedTypeRow, true) : undefined,
      })
    })

    elementsByClass.get(className)?.forEach(element => {
      const { member } = element
      if (!member) {
        return
      }
      switch (element.elementType) {
        case JdiffMemberElementTypes.FIELD: {
          const field = JavaApiSpecTransformer.parseField(element, member)
          const isEnumConstant = element.enumConstant ?? (typeKind === JavaApiTypeKinds.ENUM && field.type === className)
          add(
            isEnumConstant ? JavaApiSections.ENUM_CONSTANTS : JavaApiSections.FIELDS,
            isEnumConstant ? { ...field, memberKind: JavaApiMemberKinds.ENUM_CONSTANT, type: undefined } : field,
          )
          break
        }
        case JdiffMemberElementTypes.CONSTRUCTOR:
          add(JavaApiSections.CONSTRUCTORS, JavaApiSpecTransformer.parseExecutable(element, member))
          break
        case JdiffMemberElementTypes.METHOD:
          add(JavaApiSections.METHODS, JavaApiSpecTransformer.parseExecutable(element, member))
          break
      }
    })

    sections.forEach(members => members.sort(JavaApiSpecTransformer.compareMembers))

    return { classValue, sections }
  }

  private static toJavaApiTypeKind(elementType: string | undefined): JavaApiTypeKind {
    return isJavaApiTypeKind(elementType) ? elementType : JavaApiTypeKinds.CLASS
  }

  private static toCompatibility(element: JdiffElement, nestedSummary = false): JavaApiCompatibility {
    return {
      status: element.status,
      binaryCompatible: element.binaryCompatible,
      sourceCompatible: element.sourceCompatible,
      breaking: element.breaking,
      semver: element.semver,
      changeTypes: element.changeTypes,
      details: element.details,
      severity: JavaApiSpecTransformer.toSeverity(element, nestedSummary),
    }
  }

  private static toSeverity(element: JdiffElement, nestedSummary: boolean): JavaApiChangeSeverity | undefined {
    const { status, member, changeTypes, details, severity } = element
    if (status === JdiffStatuses.UNCHANGED && changeTypes.length === 0) {
      return undefined
    }
    // The enclosing class can show a nested summary even when the nested type has no direct changes of its own.
    if (status === JdiffStatuses.MODIFIED && !member && changeTypes.length === 0 && !details) {
      return nestedSummary ? severity : undefined
    }
    if (severity !== undefined) {
      return severity
    }
    if (element.breaking) {
      return JavaApiChangeSeverities.BREAKING
    }
    if (changeTypes.length > 0 && changeTypes.every(code => code.startsWith(ANNOTATION_CHANGE_TYPE_PREFIX))) {
      return JavaApiChangeSeverities.ANNOTATION
    }
    return JavaApiChangeSeverities.NON_BREAKING
  }

  private static parseField(element: JdiffElement, member: string): JavaApiMemberNodeValue {
    const { name, type } = JavaMemberSignatures.parseJavaFieldSignature(member)
    return {
      memberKind: JavaApiMemberKinds.FIELD,
      signature: member,
      name: element.name ?? name,
      type: element.type ?? type,
      modifiers: element.modifiers,
      deprecated: element.deprecated,
      compatibility: JavaApiSpecTransformer.toCompatibility(element),
    }
  }

  private static parseExecutable(element: JdiffElement, member: string): JavaApiMemberNodeValue {
    const { returnType, name, parameterTypes } = JavaMemberSignatures.parseJavaExecutableSignature(member)
    const isConstructor = element.elementType === JdiffMemberElementTypes.CONSTRUCTOR
    return {
      memberKind: isConstructor ? JavaApiMemberKinds.CONSTRUCTOR : JavaApiMemberKinds.METHOD,
      signature: member,
      name,
      type: returnType,
      parameterTypes,
      modifiers: element.modifiers,
      deprecated: element.deprecated,
      compatibility: JavaApiSpecTransformer.toCompatibility(element),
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
      className: element.className,
      elementType: element.elementType,
      status: element.status,
      changeTypes: isArray(element.changeTypes)
        ? element.changeTypes.map(JavaApiSpecTransformer.trimNonBlankString).filter(isString)
        : [],
      member: isString(element.member) && element.member.trim() ? element.member : undefined,
      name: JavaApiSpecTransformer.trimNonBlankString(element.name),
      type: JavaApiSpecTransformer.trimNonBlankString(element.type),
      enumConstant: typeof element.enumConstant === 'boolean' ? element.enumConstant : undefined,
      modifiers: isArray(element.modifiers)
        ? [...new Set(element.modifiers.map(JavaApiSpecTransformer.trimNonBlankString).filter(isJavaApiModifier))]
        : [],
      superclass: JavaApiSpecTransformer.trimNonBlankString(element.superclass),
      interfaces: isArray(element.interfaces)
        ? [...new Set(element.interfaces.map(JavaApiSpecTransformer.trimNonBlankString).filter(isString))]
        : [],
      severity: isJavaApiChangeSeverity(element.severity) ? element.severity : undefined,
      breaking: element.breaking === true,
      binaryCompatible: typeof element.binaryCompatible === 'boolean' ? element.binaryCompatible : undefined,
      sourceCompatible: typeof element.sourceCompatible === 'boolean' ? element.sourceCompatible : undefined,
      details: isString(element.details) && element.details.trim() ? element.details : undefined,
      semver: JavaApiSpecTransformer.trimNonBlankString(element.semver),
      deprecated: element.deprecated === true,
    }
  }

  private static trimNonBlankString(value: unknown): string | undefined {
    return typeof value === 'string' ? value.trim() || undefined : undefined
  }

  private static compareMembers(a: JavaApiMemberNodeValue, b: JavaApiMemberNodeValue): number {
    return a.name.localeCompare(b.name, 'en')
      || (a.parameterTypes ?? []).join().localeCompare((b.parameterTypes ?? []).join(), 'en')
      || a.signature.localeCompare(b.signature, 'en')
  }

}
