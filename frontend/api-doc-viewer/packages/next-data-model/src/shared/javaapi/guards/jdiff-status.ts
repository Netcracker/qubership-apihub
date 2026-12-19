import { JdiffStatuses, type JdiffStatus } from '../types/jdiff-status'
import { isString } from '../../../utilities'

const JDIFF_STATUSES: ReadonlySet<string> = new Set(Object.values(JdiffStatuses))

export function isJdiffStatus(value: unknown): value is JdiffStatus {
  return isString(value) && JDIFF_STATUSES.has(value)
}
