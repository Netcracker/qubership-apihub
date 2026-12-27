import type { DiffType } from '@netcracker/qubership-apihub-api-diff'

import { type JdiffStatus, JdiffStatuses } from '../../../shared/javaapi/types/jdiff-status'
import { HighlightVariant } from '../../abstract/tree-with-diffs/tree-node.interface'
import type { JavaApiTreeNode } from '../types/aliases'
import type { JavaApiCompatibility } from './node-value'

export type JavaApiRowDiff = {
  readonly backgroundColor: HighlightVariant
  readonly diffType: DiffType
}

const STATUS_BACKGROUNDS: Readonly<Record<JdiffStatus, HighlightVariant>> = {
  [JdiffStatuses.NEW]: HighlightVariant.Green,
  [JdiffStatuses.REMOVED]: HighlightVariant.Red,
  [JdiffStatuses.MODIFIED]: HighlightVariant.Yellow,
  [JdiffStatuses.UNCHANGED]: HighlightVariant.Yellow,
}

export class JavaApiRowDiffs {
  public static hasChangeInfoContent(compatibility: JavaApiCompatibility | undefined): compatibility is JavaApiCompatibility {
    return !!(compatibility?.severity && (
      compatibility.details
      || compatibility.changeTypes.length > 0
      || compatibility.binaryCompatible !== undefined
      || compatibility.sourceCompatible !== undefined
      || compatibility.semver
    ))
  }

  public static takeRowDiff(node: JavaApiTreeNode): JavaApiRowDiff | undefined {
    const value = node.value()
    const compatibility = value && 'compatibility' in value ? value.compatibility : undefined
    if (!compatibility?.severity) {
      return undefined
    }
    return {
      backgroundColor: STATUS_BACKGROUNDS[compatibility.status],
      diffType: compatibility.severity,
    }
  }
}
