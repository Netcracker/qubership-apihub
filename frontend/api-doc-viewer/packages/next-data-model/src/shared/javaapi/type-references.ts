import { isArray, isObject, isString } from '../../utilities'
import { isJavaApiTypeKind, isJdiffStatus } from './guards/jdiff'
import { JdiffChanges } from './jdiff-changes'
import type { JavaApiTypeReference } from './types/type-reference'

export class JavaTypeReferences {
  public static collectJavaApiClassNames(source: unknown): ReadonlySet<string> {
    const names = new Set<string>()
    for (const { element } of JdiffChanges.read(source)) {
      if (JavaTypeReferences.isValidJdiffElement(element)) {
        names.add(element.className)
      }
    }
    return names
  }

  public static collectJavaApiTypeReferences(source: unknown): ReadonlyMap<string, JavaApiTypeReference> {
    const references = new Map<string, JavaApiTypeReference>()
    if (!isObject(source)) {
      return references
    }

    for (const { element } of JdiffChanges.read(source)) {
      if (!JavaTypeReferences.isValidJdiffElement(element)) {
        continue
      }
      const className = element.className
      const hasMember = isString(element.member) && element.member.trim().length > 0
      if (!hasMember && isJavaApiTypeKind(element.elementType)) {
        references.set(className, { qualifiedName: className, className, typeKind: element.elementType })
      } else if (!references.has(className)) {
        references.set(className, { qualifiedName: className, className })
      }
    }

    if (isArray(source.typeRefs)) {
      JavaTypeReferences.mergeExplicitTypeReferences(source.typeRefs, references)
    }
    return references
  }

  private static isValidJdiffElement(element: unknown): element is {
    className: string
    elementType: string
    member?: unknown
  } {
    return isObject(element)
      && isString(element.className)
      && element.className.trim().length > 0
      && isString(element.elementType)
      && isJdiffStatus(element.status)
  }

  private static mergeExplicitTypeReferences(
    typeRefs: readonly unknown[],
    references: Map<string, JavaApiTypeReference>,
  ): void {
    const aliasesByClassName = new Map<string, Set<string>>()
    typeRefs.forEach((entry: unknown) => {
      if (!isObject(entry) || !isString(entry.qualifiedName) || !entry.qualifiedName.trim()) {
        return
      }
      const entryClassName = isString(entry.className) && entry.className.trim() ? entry.className : undefined
      const entryTypeKind = isJavaApiTypeKind(entry.typeKind) ? entry.typeKind : undefined
      const existingByQualifiedName = references.get(entry.qualifiedName)
      const resolvedClassName = entryClassName ?? existingByQualifiedName?.className
      const existingByClassName = resolvedClassName !== undefined ? references.get(resolvedClassName) : undefined
      const className = existingByClassName?.className ?? existingByQualifiedName?.className ?? entryClassName
      const typeKind = existingByClassName?.typeKind ?? existingByQualifiedName?.typeKind ?? entryTypeKind
      const qualifiedName = [
        existingByClassName?.qualifiedName,
        existingByQualifiedName?.qualifiedName,
        entry.qualifiedName,
      ].find(name => name !== undefined && name !== resolvedClassName)
        ?? existingByQualifiedName?.qualifiedName ?? entry.qualifiedName
      const merged: JavaApiTypeReference = {
        qualifiedName,
        ...(className ? { className } : {}),
        ...(typeKind ? { typeKind } : {}),
      }
      if (resolvedClassName !== undefined) {
        const aliases = aliasesByClassName.get(resolvedClassName) ?? new Set<string>()
        aliases.add(entry.qualifiedName)
        aliasesByClassName.set(resolvedClassName, aliases)
        references.set(resolvedClassName, merged)
        aliases.forEach(alias => references.set(alias, merged))
      }
      references.set(entry.qualifiedName, merged)
    })
  }
}
