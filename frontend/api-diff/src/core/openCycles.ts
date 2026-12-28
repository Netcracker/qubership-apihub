import { EvaluationCacheService } from '@netcracker/qubership-apihub-api-unifier'

/**
 * Tracks which nodes of one comparison are still being compared. A result that reached an open ancestor
 * outside its own subtree is incomplete: the ancestor's diffs are recorded later, so only the merged
 * reference reaches them.
 */
export interface OpenCycles {
  /** Opens a node and returns its depth on the active stack. */
  enter(): number
  /** Closes the node at `depth` and returns true when its subtree reached an ancestor that is still open. */
  exit(depth: number): boolean
  /** Records a visit to the open node at `depth`. Depth 0 represents an ancestor whose exact depth is unknown. */
  reach(depth: number): void
}

const UNKNOWN_OPEN_NODE_DEPTH = 0
const openCyclesByComparison = new WeakMap<EvaluationCacheService, OpenCycles>()

const createOpenCycles = (): OpenCycles => {
  // Stores the smallest open depth reached by the subtree of each open node, indexed by depth.
  const reached: number[] = [Infinity]
  return {
    enter: () => reached.push(Infinity) - 1,
    exit: (depth) => {
      const least = reached[depth]
      reached.length = depth
      if (least >= depth) {
        return false
      }
      reached[depth - 1] = Math.min(reached[depth - 1], least)
      return true
    },
    reach: (depth) => {
      const current = reached.length - 1
      reached[current] = Math.min(reached[current], depth)
    },
  }
}

export const resolveOpenCycles = (mergedJsoCache: EvaluationCacheService): OpenCycles => {
  let openCycles = openCyclesByComparison.get(mergedJsoCache)
  if (!openCycles) {
    openCycles = createOpenCycles()
    openCyclesByComparison.set(mergedJsoCache, openCycles)
  }
  return openCycles
}

/** Records reuse of a cached result whose own subtree reached an open cycle. */
export const reachUnknownOpenNode = (openCycles: OpenCycles): void => openCycles.reach(UNKNOWN_OPEN_NODE_DEPTH)
