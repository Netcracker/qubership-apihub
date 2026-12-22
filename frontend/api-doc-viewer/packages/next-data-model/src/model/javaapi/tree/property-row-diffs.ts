import { DiffAction, type DiffType } from '@netcracker/qubership-apihub-api-diff'

import { type JdiffStatus, JdiffStatuses } from '../../../shared/javaapi/types/jdiff-status'
import { HighlightVariant } from '../../abstract/tree-with-diffs/tree-node.interface'
import type { JavaApiTreeNode } from '../types/aliases'

export type JavaApiRowDiff = {
  readonly backgroundColor: HighlightVariant
  readonly diffType: DiffType
}

type DiffActionValue = typeof DiffAction[keyof typeof DiffAction]

const STATUS_ACTIONS: Readonly<Record<JdiffStatus, DiffActionValue>> = {
  [JdiffStatuses.NEW]: DiffAction.add,
  [JdiffStatuses.REMOVED]: DiffAction.remove,
  [JdiffStatuses.MODIFIED]: DiffAction.replace,
  [JdiffStatuses.UNCHANGED]: DiffAction.replace,
}

const ACTION_BACKGROUNDS: Readonly<Record<DiffActionValue, HighlightVariant>> = {
  [DiffAction.add]: HighlightVariant.Green,
  [DiffAction.remove]: HighlightVariant.Red,
  [DiffAction.replace]: HighlightVariant.Yellow,
  [DiffAction.rename]: HighlightVariant.Yellow,
}

export class JavaApiRowDiffs {
  public static takeRowDiff(node: JavaApiTreeNode): JavaApiRowDiff | undefined {
    const value = node.value()
    const compatibility = value && 'compatibility' in value ? value.compatibility : undefined
    if (!compatibility?.severity) {
      return undefined
    }
    const action = STATUS_ACTIONS[compatibility.status]
    if (!action) {
      return undefined
    }
    const diffType: DiffType = compatibility.severity
    return {
      backgroundColor: ACTION_BACKGROUNDS[action],
      diffType,
    }
  }
}
