import type {
  JavaApiChangeDescription,
  JavaApiChangeRowType,
  JavaApiClassListItem,
} from '../../../model/javaapi/class-list/class-list-item'
import { type JavaApiChangeSeverity, JavaApiTypeKinds } from '../../../model/javaapi/tree/node-value'
import { describeJavaApiElementChanges } from '../../../shared/javaapi/change-descriptions'
import { isJavaApiModifier, isJavaApiTypeKind } from '../../../shared/javaapi/guards'
import { toJavaDisplayName, toJavaPackageName } from '../../../shared/javaapi/type-names'
import { type JdiffStatus, JdiffStatuses } from '../../../shared/javaapi/types/jdiff-status'
import type { JavaApiModifier } from '../../../shared/javaapi/types/modifier'
import { isArray } from '../../../utilities'
import { type JdiffElementFields, JdiffElementHelper } from '../shared/jdiff-element-helper'

export type JavaApiChangeRow = {
  readonly changeId: string
  readonly classId: string
  readonly kind?: string
  readonly methodId?: string
  readonly changeType: JavaApiChangeRowType
  readonly severity: JavaApiChangeSeverity
  readonly description?: string
  readonly details: {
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
}

export type JavaApiChangesClassListBuilderParams = {
  readonly changes: readonly JavaApiChangeRow[]
}

const CHANGE_TYPE_STATUSES: Record<JavaApiChangeRowType, JdiffStatus> = {
  added: JdiffStatuses.NEW,
  removed: JdiffStatuses.REMOVED,
  changed: JdiffStatuses.MODIFIED,
  deprecated: JdiffStatuses.UNCHANGED,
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
    const changedRows = JdiffElementHelper.orderTypeRowFirst(typeRow, rows)
      .filter(row => !JdiffElementHelper.isInheritedTypeChange(toElementFields(row)))
    if (changedRows.length === 0) {
      return undefined
    }
    const elements = changedRows.map(toElementFields)
    const memberKindCounts = JdiffElementHelper.countMemberKinds(elements)
    const changeCounts = JdiffElementHelper.createChangeCounts()
    changedRows.forEach(row => {
      changeCounts[row.severity]++
    })
    const modifiers = typeRow?.details.modifiers
    const deprecated = typeRow?.details.deprecated
    return {
      className,
      displayName: toJavaDisplayName(className),
      packageName: toJavaPackageName(className),
      typeKind: JdiffElementHelper.toJavaApiTypeKind(
        typeRow ? toElementFields(typeRow).elementType : rows.find(row => row.kind !== undefined)?.kind?.toUpperCase(),
      ),
      ...(modifiers !== undefined
        ? { modifiers: [...new Set(isArray(modifiers) ? modifiers.filter(isJavaApiModifier) : [])] }
        : {}),
      ...(deprecated !== undefined ? { deprecated: deprecated === true } : {}),
      memberCount: Object.values(memberKindCounts).reduce((total, count) => total + count, 0),
      memberKindCounts,
      changeCounts,
      changeAction: JdiffElementHelper.toJavaApiChangeAction(typeRow ? toElementFields(typeRow) : undefined, elements),
      changes: changedRows.flatMap(row => {
        const elementFields = toElementFields(row)
        const [subject, kindWord] = JdiffElementHelper.describeJdiffSubject(className, elementFields)
        return describeJavaApiElementChanges(
          elementFields.status ?? '',
          elementFields.changeTypes ?? [],
          subject,
          kindWord,
          row.details.details,
        )
          .map<JavaApiChangeDescription>(description => ({
            severity: row.severity,
            description,
            typeChange: row === typeRow ? true : undefined,
          }))
      }),
      // The rows carry no raw jdiff elements; the class viewer reads them from the report or diff document
      elements: [],
    }
  }
}

function toElementFields(row: JavaApiChangeRow): JdiffElementFields {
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
    changeTypes: row.changeType === 'deprecated' && changeTypes.length === 0
      ? ['ANNOTATION_DEPRECATED_ADDED']
      : changeTypes,
    details: row.details.details,
  }
}
