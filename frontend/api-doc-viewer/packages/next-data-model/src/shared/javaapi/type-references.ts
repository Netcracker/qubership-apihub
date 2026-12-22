import { isArray, isObject, isString } from '../../utilities'
import { isJavaApiTypeKind } from './guards/element-kind'
import type { JavaApiTypeReference } from './types/type-reference'

class JavaTypeReferences {
  public static collectJavaApiTypeReferences(source: unknown): ReadonlyMap<string, JavaApiTypeReference> {
    const references = new Map<string, JavaApiTypeReference>()
    if (!isObject(source)) {
      return references
    }

    if (isArray(source.artifacts)) {
      JavaTypeReferences.collectArtifactTypeReferences(source.artifacts, references)
    }

    if (isArray(source.typeRefs)) {
      JavaTypeReferences.mergeExplicitTypeReferences(source.typeRefs, references)
    }
    return references
  }

  private static collectArtifactTypeReferences(
    artifacts: readonly unknown[],
    references: Map<string, JavaApiTypeReference>,
  ): void {
    artifacts.forEach((artifact: unknown) => {
      if (!isObject(artifact) || !isArray(artifact.changes)) {
        return
      }
      artifact.changes.forEach((element: unknown) => {
        if (!isObject(element) || !isString(element.className) || !element.className.trim()) {
          return
        }
        const className = element.className
        if (isString(element.elementType) && isJavaApiTypeKind(element.elementType)) {
          references.set(className, { qualifiedName: className, className, typeKind: element.elementType })
        } else if (!references.has(className)) {
          references.set(className, { qualifiedName: className, className })
        }
      })
    })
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
      const entryTypeKind = isString(entry.typeKind) && isJavaApiTypeKind(entry.typeKind) ? entry.typeKind : undefined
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

export const { collectJavaApiTypeReferences } = JavaTypeReferences
