import { JavaApiChangeSeverities, type JavaApiChangeSeverity } from '../../../model/javaapi/tree/node-value'
import { isString } from '../../../utilities'

const CHANGE_SEVERITIES: ReadonlySet<string> = new Set(Object.values(JavaApiChangeSeverities))

export function isJavaApiChangeSeverity(value: unknown): value is JavaApiChangeSeverity {
  return isString(value) && CHANGE_SEVERITIES.has(value)
}
