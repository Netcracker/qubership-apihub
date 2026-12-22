import { ANNOTATION_DEPRECATED_ADDED } from '../../../shared/javaapi/change-descriptions'
import {
  type JavaApiChangeRowType,
  JavaApiChangeRowTypes,
  type JavaApiClassListItem,
} from '../../../model/javaapi/class-list/class-list-item'
import { type JavaApiChangeSeverity, JavaApiTypeKinds } from '../../../model/javaapi/tree/node-value'
import { isJavaApiTypeKind } from '../../../shared/javaapi/guards'
import { toJavaDisplayName, toJavaPackageName } from '../../../shared/javaapi/type-names'
import { type JdiffStatus, JdiffStatuses } from '../../../shared/javaapi/types/jdiff-status'
import type { JavaApiModifier } from '../../../shared/javaapi/types/modifier'
import { type JdiffElementFields, JdiffElementHelper } from '../shared/jdiff-element-helper'

export type JavaApiChangeDetails = {
  readonly elementType: string
  readonly member?: string
  readonly name?: string
  readonly modifiers?: readonly JavaApiModifier[]
  readonly deprecated?: boolean
  readonly changeTypes?: readonly string[]
  readonly status?: string
  readonly semver?: string
  readonly details?: string
}

export type JavaApiChangeRow = {
  readonly changeId: string
  readonly classId: string
  readonly kind?: string
  readonly methodId?: string
  readonly changeType: JavaApiChangeRowType
  readonly severity: JavaApiChangeSeverity
  readonly description?: string
  readonly details: JavaApiChangeDetails
}

export type JavaApiChangesClassListBuilderParams = {
  readonly changes: readonly JavaApiChangeRow[]
}

const CHANGE_TYPE_STATUSES: Record<JavaApiChangeRowType, JdiffStatus> = {
  added: JdiffStatuses.NEW,
  removed: JdiffStatuses.REMOVED,
  changed: JdiffStatuses.MODIFIED,
  [JavaApiChangeRowTypes.DEPRECATED]: JdiffStatuses.UNCHANGED,
}

export class JavaApiChangesClassListBuilder {
  private readonly changes: readonly JavaApiChangeRow[]

  constructor({ changes }: JavaApiChangesClassListBuilderParams) {
    this.changes = changes
  }

  public build(): JavaApiClassListItem[] {
    return [...this.groupRowsByClass()]
      .map(([className, rows]) => this.toClassListItem(className, rows))
      .filter(item => item !== undefined)
      .sort(JdiffElementHelper.compareClassListItems)
  }

  private groupRowsByClass(): Map<string, JavaApiChangeRow[]> {
    const byClass = new Map<string, JavaApiChangeRow[]>()
    this.changes.forEach(row => {
      const rows = byClass.get(row.classId)
      if (rows) {
        rows.push(row)
      } else {
        byClass.set(row.classId, [row])
      }
    })
    return byClass
  }

  private toClassListItem(className: string, rows: readonly JavaApiChangeRow[]): JavaApiClassListItem | undefined {
    const typeRow = rows.find(row => !row.details.member && isJavaApiTypeKind(row.details.elementType))
    const typeFields = typeRow && this.toElementFields(typeRow)
    const changedRows = JdiffElementHelper.orderTypeRowFirst(typeRow, rows)
      .map(row => ({ row, element: (row === typeRow ? typeFields : undefined) ?? this.toElementFields(row) }))
      .filter(({ element }) => !JdiffElementHelper.isInheritedTypeChange(element))
    if (changedRows.length === 0) {
      return undefined
    }
    const elements = changedRows.map(({ element }) => element)
    const memberKindCounts = JdiffElementHelper.countMemberKinds(elements)
    const changeCounts = JdiffElementHelper.createChangeCounts()
    changedRows.forEach(({ row }) => {
      changeCounts[row.severity]++
    })
    const modifiers = typeRow?.details.modifiers
    const deprecated = typeRow?.details.deprecated
    return {
      className,
      displayName: toJavaDisplayName(className),
      packageName: toJavaPackageName(className),
      typeKind: JdiffElementHelper.toJavaApiTypeKind(
        typeFields?.elementType ?? rows.find(row => row.kind !== undefined)?.kind?.toUpperCase(),
      ),
      ...(modifiers !== undefined
        ? { modifiers: JdiffElementHelper.normalizeModifiers(modifiers) }
        : {}),
      ...(deprecated !== undefined ? { deprecated: deprecated === true } : {}),
      memberCount: Object.values(memberKindCounts).reduce((total, count) => total + count, 0),
      memberKindCounts,
      changeCounts,
      changeAction: JdiffElementHelper.toJavaApiChangeAction(typeFields, elements),
      changes: changedRows.flatMap(({ row, element }) => JdiffElementHelper.describeChanges(
        className, element, row.severity, row === typeRow,
      )),
      // The rows carry no raw jdiff elements; the class viewer reads them from the report or diff document
      elements: [],
    }
  }

  private toElementFields(row: JavaApiChangeRow): JdiffElementFields {
    const changeTypes = row.details.changeTypes ?? []
    const kind = row.kind?.toUpperCase()
    const elementType = !row.details.member && row.details.elementType === JavaApiTypeKinds.CLASS && isJavaApiTypeKind(kind)
      ? kind
      : row.details.elementType
    return {
      elementType,
      member: row.details.member,
      name: row.details.name,
      status: row.details.status || CHANGE_TYPE_STATUSES[row.changeType],
      changeTypes: row.changeType === JavaApiChangeRowTypes.DEPRECATED && changeTypes.length === 0
        ? [ANNOTATION_DEPRECATED_ADDED]
        : changeTypes,
      details: row.details.details,
    }
  }
}
