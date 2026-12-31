import {
  JavaApiChangeSeverities,
  type JavaApiChangeSeverity,
  type JavaApiTypeKind,
  JavaApiTypeKinds,
} from '../../../model/javaapi/tree/node-value'
import { type JdiffStatus, JdiffStatuses } from '../types/jdiff-status'
import { type JavaApiModifier, JavaApiModifiers } from '../types/modifier'

const CHANGE_SEVERITIES: ReadonlySet<string> = new Set(Object.values(JavaApiChangeSeverities))
const TYPE_KINDS: ReadonlySet<string> = new Set(Object.values(JavaApiTypeKinds))
const JDIFF_STATUSES: ReadonlySet<string> = new Set(Object.values(JdiffStatuses))
const MODIFIERS: ReadonlySet<string> = new Set(Object.values(JavaApiModifiers))

export function isJavaApiChangeSeverity(value: unknown): value is JavaApiChangeSeverity {
  return typeof value === 'string' && CHANGE_SEVERITIES.has(value)
}

export function isJavaApiTypeKind(value: unknown): value is JavaApiTypeKind {
  return typeof value === 'string' && TYPE_KINDS.has(value)
}

export function isJdiffStatus(value: unknown): value is JdiffStatus {
  return typeof value === 'string' && JDIFF_STATUSES.has(value)
}

export function isJavaApiModifier(value: unknown): value is JavaApiModifier {
  return typeof value === 'string' && MODIFIERS.has(value)
}
