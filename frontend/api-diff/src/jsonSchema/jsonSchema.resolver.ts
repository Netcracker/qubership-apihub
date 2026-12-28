import { getNodeRules } from '@netcracker/qubership-apihub-json-crawl'
import {
  addDiffObjectToContainer,
  annotation,
  ANY_COMBINER_INDEX,
  ANY_COMBINER_PATH,
  breaking,
  createChildContext,
  createDiffEntry,
  diffFactory,
  getOrCreateChildDiffAdd,
  getOrCreateChildDiffRemove,
  nestedCompare,
  type OpenCycles,
  reachUnknownOpenNode,
  resolveCustomScopeProviders,
  resolveOpenCycles,
  risky,
  shareCustomScopeProviders,
} from '../core'
import type {
  CompareResolver,
  CompareResult,
  CompareScope,
  CustomScope,
  Diff,
  DiffEntry,
  InternalCompareOptions,
} from '../types'
import { isArray, isObject, onlyExistedArrayIndexes } from '../utils'
import {
  copyDescriptors,
  copySyntheticEmptySchemaAnyOfMark,
  createEvaluationCacheService,
  EvaluationCacheService,
  JSON_SCHEMA_NODE_SYNTHETIC_TYPE_ANY,
  JSON_SCHEMA_NODE_SYNTHETIC_TYPE_NOTHING,
  JSON_SCHEMA_NODE_TYPE_INTEGER,
  JSON_SCHEMA_NODE_TYPE_NUMBER,
  JSON_SCHEMA_PROPERTY_TYPE,
} from '@netcracker/qubership-apihub-api-unifier'

interface ActiveCombiner {
  merged: unknown[]
  openCycles: OpenCycles
  openDepth: number
}

type ActiveCombinersByCustomScope = Map<CustomScope, ActiveCombiner>
type ActiveCombinersByScope = Map<CompareScope, ActiveCombinersByCustomScope>
type ActiveCombinersByAfter = Map<unknown[], ActiveCombinersByScope>
type ActiveCombinersByBefore = Map<unknown[], ActiveCombinersByAfter>

interface ScoredCombinerPair {
  before: number
  after: number
  incompatibleType: boolean
  dangerousCount: number
  structuralCount: number
  totalCount: number
}

const rootCacheByTrialCache = new WeakMap<EvaluationCacheService, EvaluationCacheService>()
const activeCombinersByRootCache = new WeakMap<EvaluationCacheService, ActiveCombinersByBefore>()

const resolveRootCache = (cache: EvaluationCacheService): EvaluationCacheService =>
  rootCacheByTrialCache.get(cache) ?? cache

const getActiveCombiner = (
  rootCache: EvaluationCacheService,
  beforeArr: unknown[],
  afterArr: unknown[],
  scope: CompareScope,
  customScope: CustomScope,
): ActiveCombiner | undefined =>
  activeCombinersByRootCache.get(rootCache)?.get(beforeArr)?.get(afterArr)?.get(scope)?.get(customScope)

const registerActiveCombiner = (
  rootCache: EvaluationCacheService,
  beforeArr: unknown[],
  afterArr: unknown[],
  scope: CompareScope,
  customScope: CustomScope,
  activeCombiner: ActiveCombiner,
): void => {
  let byBefore = activeCombinersByRootCache.get(rootCache)
  if (!byBefore) {
    byBefore = new Map()
    activeCombinersByRootCache.set(rootCache, byBefore)
  }
  let byAfter = byBefore.get(beforeArr)
  if (!byAfter) {
    byAfter = new Map()
    byBefore.set(beforeArr, byAfter)
  }
  let byScope = byAfter.get(afterArr)
  if (!byScope) {
    byScope = new Map()
    byAfter.set(afterArr, byScope)
  }
  let byCustomScope = byScope.get(scope)
  if (!byCustomScope) {
    byCustomScope = new Map()
    byScope.set(scope, byCustomScope)
  }
  byCustomScope.set(customScope, activeCombiner)
}

const unregisterActiveCombiner = (
  rootCache: EvaluationCacheService,
  beforeArr: unknown[],
  afterArr: unknown[],
  scope: CompareScope,
  customScope: CustomScope,
): void => {
  const byBefore = activeCombinersByRootCache.get(rootCache)
  const byAfter = byBefore?.get(beforeArr)
  const byScope = byAfter?.get(afterArr)
  const byCustomScope = byScope?.get(scope)
  if (!byCustomScope) {
    return
  }
  byCustomScope.delete(customScope)
  if (byCustomScope.size === 0) {
    byScope!.delete(scope)
    if (byScope!.size === 0) {
      byAfter!.delete(afterArr)
      if (byAfter!.size === 0) {
        byBefore!.delete(beforeArr)
      }
    }
  }
}

const haveSameLastRef = (a: string[], b: string[]): boolean => {
  // Compare last refs — these are the direct $ref targets at the current level.
  // Earlier entries are transitive refs from nested allOf inheritance and would
  // cause false matches between unrelated schemas sharing a common base.
  return a.length > 0 && b.length > 0 && a[a.length - 1] === b[b.length - 1]
}

// Compares two combiner options by own enumerable string keys, excluding symbol metadata.
// Memoizing each visited object pair prevents exponential traversal on shared DAG schemas.
const haveEqualContent = (left: unknown, right: unknown): boolean => {
  const visited = new Map<unknown, Set<unknown>>()
  const stack: [unknown, unknown][] = [[left, right]]
  while (stack.length > 0) {
    const [a, b] = stack.pop()!
    if (Object.is(a, b)) { continue }
    if (!isObject(a) || !isObject(b) || isArray(a) !== isArray(b)) { return false }
    if (isArray(a) && isArray(b) && a.length !== b.length) { return false }
    let comparedWith = visited.get(a)
    if (!comparedWith) {
      comparedWith = new Set()
      visited.set(a, comparedWith)
    }
    if (comparedWith.has(b)) { continue }
    comparedWith.add(b)
    const keys = Object.keys(a)
    if (keys.length !== Object.keys(b).length) { return false }
    for (const key of keys) {
      if (!Object.prototype.hasOwnProperty.call(b, key)) { return false }
      stack.push([(a as Record<PropertyKey, unknown>)[key], (b as Record<PropertyKey, unknown>)[key]])
    }
  }
  return true
}

const getConcreteSchemaType = (item: unknown): string | undefined => {
  if (!isObject(item)) {
    return undefined
  }
  const schemaType = item[JSON_SCHEMA_PROPERTY_TYPE]
  if (
    typeof schemaType !== 'string' ||
    schemaType === JSON_SCHEMA_NODE_SYNTHETIC_TYPE_ANY ||
    schemaType === JSON_SCHEMA_NODE_SYNTHETIC_TYPE_NOTHING
  ) {
    return undefined
  }
  return schemaType
}

const isNumericType = (schemaType: string): boolean =>
  schemaType === JSON_SCHEMA_NODE_TYPE_INTEGER || schemaType === JSON_SCHEMA_NODE_TYPE_NUMBER

const hasIncompatibleType = (beforeItem: unknown, afterItem: unknown): boolean => {
  const beforeType = getConcreteSchemaType(beforeItem)
  const afterType = getConcreteSchemaType(afterItem)
  if (beforeType === undefined || afterType === undefined) {
    return false
  }
  if (beforeType === afterType) {
    return false
  }
  return !(isNumericType(beforeType) && isNumericType(afterType))
}

const dangerousSeverityCount = (diffs: Diff[]): number => {
  let count = 0
  for (let i = 0; i < diffs.length; i++) {
    const diffType = diffs[i].type
    if (diffType === breaking || diffType === risky) {
      count++
    }
  }
  return count
}

const structuralDiffCount = (diffs: Diff[]): number => {
  let count = 0
  for (let i = 0; i < diffs.length; i++) {
    if (diffs[i].type !== annotation) {
      count++
    }
  }
  return count
}

export const combinersCompareResolver: CompareResolver = (ctx) => {
  const { before, after, options, scope, rules: ctxRules, customScope: ctxCustomScope, path } = ctx
  const { metaKey } = options
  const { patchAt, interner } = resolveCustomScopeProviders(options)
  if (!before || !after) {
    return { diffs: [], ownerDiffEntry: undefined, merged: undefined }
  }

  if (!isArray(before.value) || !isArray(after.value)) {
    const diffEntry = createDiffEntry(ctx, diffFactory.replaced(ctx))
    // actually we don't make deep copy here and create "way to modify" original source
    return { diffs: [diffEntry.diff], ownerDiffEntry: diffEntry, merged: after.value }
  }

  const beforeValue = before.value
  const afterValue = after.value

  const rootCache = resolveRootCache(options.mergedJsoCache)
  const openCycles = resolveOpenCycles(options.mergedJsoCache)
  const activeCombiner = getActiveCombiner(rootCache, beforeValue, afterValue, scope, ctxCustomScope)
  if (activeCombiner !== undefined) {
    // Active combiners are keyed by rootCache, while openCycles is per-cache (root vs trial).
    // Only reach the exact depth when both belong to the same OpenCycles stack; otherwise record
    // an unknown open ancestor outside the trial's own stack.
    if (activeCombiner.openCycles === openCycles) {
      openCycles.reach(activeCombiner.openDepth)
    } else {
      reachUnknownOpenNode(openCycles)
    }
    return {
      diffs: [],
      ownerDiffEntry: undefined,
      merged: activeCombiner.merged,
      skipCache: true,
    }
  }

  // match combiners
  const beforeArrayIndexes = onlyExistedArrayIndexes(beforeValue)
  const afterArrayIndexes = onlyExistedArrayIndexes(afterValue)
  const beforeUnmatchedIndexes = new Set<number>(beforeArrayIndexes)
  const afterUnmatchedIndexes = new Set<number>(afterArrayIndexes)
  const mergedCombinerJsoArray: unknown[] = []
  const diffs: Set<Diff> = new Set()

  const rules = getNodeRules(ctxRules, ANY_COMBINER_INDEX, ANY_COMBINER_PATH, beforeValue) || {}

  const compareCombinerItems = (beforeItem: unknown, afterItem: unknown) => {
    let computedFresh = false
    const compared = options.mergedJsoCache.cacheEvaluationResultByFootprint<unknown[], CompareResult>(
      [beforeItem, afterItem, scope, ctxCustomScope],
      ([b, a]) => {
        computedFresh = true
        return nestedCompare(b, a, ctxCustomScope, { ...options, rules, compareScope: scope })
      },
      { diffs: [], ownerDiffEntry: undefined, merged: {}, reachedOpenCycle: true },
      (result, guard) => {
        guard.diffs.push(...result.diffs)
        guard.reachedOpenCycle = result.reachedOpenCycle
        if (isObject(guard.merged) && isObject(result.merged))
          guard.merged = copyDescriptors(guard.merged, result.merged)
        else
          guard.merged = result.merged
        return guard
      })
    if (!computedFresh && compared.reachedOpenCycle) {
      reachUnknownOpenNode(openCycles)
    }
    return compared
  }

  const compareCombinerItemsTrial = (beforeItem: unknown, afterItem: unknown) => {
    // Reuse the outer trial's caches for nested trials. Creating a fresh cache at each
    // nesting level would re-compare lower subtrees for every outer pair and grow
    // exponentially with combiner depth.
    if (rootCacheByTrialCache.has(options.mergedJsoCache)) {
      return compareCombinerItems(beforeItem, afterItem)
    }
    const trialMergedJsoCache = createEvaluationCacheService()
    rootCacheByTrialCache.set(trialMergedJsoCache, rootCache)
    shareCustomScopeProviders(options.mergedJsoCache, trialMergedJsoCache)
    const trialOptions: InternalCompareOptions = {
      ...options,
      rules,
      compareScope: scope,
      mergedJsoCache: trialMergedJsoCache,
      diffUniquenessCache: createEvaluationCacheService(),
      createdMergedJso: new Set(),
      onCreateDiffError: undefined,
    }
    return nestedCompare(beforeItem, afterItem, ctxCustomScope, trialOptions)
  }

  const commitMatchedPair = (beforeIndex: number, afterIndex: number): void => {
    beforeUnmatchedIndexes.delete(beforeIndex)
    afterUnmatchedIndexes.delete(afterIndex)
    const { diffs: localDiffs, merged } = compareCombinerItems(
      beforeValue[beforeIndex],
      afterValue[afterIndex],
    )
    mergedCombinerJsoArray[afterIndex] = merged
    localDiffs.forEach(diff => diffs.add(diff))
  }

  const openDepth = openCycles.enter()
  let reachedOpenCycle = false
  registerActiveCombiner(rootCache, beforeValue, afterValue, scope, ctxCustomScope, {
    merged: mergedCombinerJsoArray,
    openCycles,
    openDepth,
  })
  try {
    // Stage 1: match combiner options that have the same last $ref.
    // When schema names match, those two branches represent the same named definition.
    const { inlineRefsFlag } = options
    if (inlineRefsFlag) {
      for (const i of beforeArrayIndexes) {
        if (!beforeUnmatchedIndexes.has(i)) { continue }
        const beforeItem = beforeValue[i]
        if (!isObject(beforeItem)) { continue }
        const beforeRefs = beforeItem[inlineRefsFlag] as string[] | undefined
        if (!beforeRefs?.length) { continue }

        for (const j of afterArrayIndexes) {
          if (!afterUnmatchedIndexes.has(j)) { continue }
          const afterItem = afterValue[j]
          if (!isObject(afterItem)) { continue }
          const afterRefs = afterItem[inlineRefsFlag] as string[] | undefined
          if (!afterRefs?.length) { continue }

          if (haveSameLastRef(beforeRefs, afterRefs)) {
            commitMatchedPair(i, j)
            break
          }
        }
      }
    }

    // Stage 2: match structurally identical options before scoring ambiguous pairs.
    if (beforeUnmatchedIndexes.size > 0 && afterUnmatchedIndexes.size > 0) {
      for (const i of beforeArrayIndexes) {
        if (!beforeUnmatchedIndexes.has(i)) { continue }
        const beforeItem = beforeValue[i]
        for (const j of afterArrayIndexes) {
          if (!afterUnmatchedIndexes.has(j)) { continue }
          const afterItem = afterValue[j]
          if (!haveEqualContent(beforeItem, afterItem)) { continue }
          const { diffs: localDiffs, merged } = compareCombinerItems(beforeItem, afterItem)
          if (!localDiffs.length) {
            beforeUnmatchedIndexes.delete(i)
            afterUnmatchedIndexes.delete(j)
            mergedCombinerJsoArray[j] = merged
            break
          }
        }
      }
    }

    // Stage 3: commit trivial 1x1 leftovers and unambiguous unique-type pairs directly.
    if (beforeUnmatchedIndexes.size > 0 && afterUnmatchedIndexes.size > 0) {
      if (beforeUnmatchedIndexes.size === 1 && afterUnmatchedIndexes.size === 1) {
        const [i] = beforeUnmatchedIndexes
        const [j] = afterUnmatchedIndexes
        commitMatchedPair(i, j)
      } else {
        let allRemainingTyped = true
        const beforeByType = new Map<string, number[]>()
        for (const i of beforeUnmatchedIndexes) {
          const schemaType = getConcreteSchemaType(beforeValue[i])
          if (schemaType === undefined) {
            allRemainingTyped = false
            break
          }
          const indexes = beforeByType.get(schemaType)
          if (indexes) {
            indexes.push(i)
          } else {
            beforeByType.set(schemaType, [i])
          }
        }
        const afterByType = new Map<string, number[]>()
        if (allRemainingTyped) {
          for (const j of afterUnmatchedIndexes) {
            const schemaType = getConcreteSchemaType(afterValue[j])
            if (schemaType === undefined) {
              allRemainingTyped = false
              break
            }
            const indexes = afterByType.get(schemaType)
            if (indexes) {
              indexes.push(j)
            } else {
              afterByType.set(schemaType, [j])
            }
          }
        }
        if (allRemainingTyped) {
          const hasInteger = beforeByType.has(JSON_SCHEMA_NODE_TYPE_INTEGER) || afterByType.has(JSON_SCHEMA_NODE_TYPE_INTEGER)
          const hasNumber = beforeByType.has(JSON_SCHEMA_NODE_TYPE_NUMBER) || afterByType.has(JSON_SCHEMA_NODE_TYPE_NUMBER)
          const hasMixedNumericTypes = hasInteger && hasNumber
          for (const [schemaType, beforeIndexes] of beforeByType) {
            if (beforeIndexes.length !== 1) { continue }
            if (hasMixedNumericTypes && isNumericType(schemaType)) { continue }
            const afterIndexes = afterByType.get(schemaType)
            if (!afterIndexes || afterIndexes.length !== 1) { continue }
            commitMatchedPair(beforeIndexes[0], afterIndexes[0])
          }
        }
      }
    }

    // Stage 4: score remaining ambiguous combinations in isolated trial caches, then commit winners.
    if (beforeUnmatchedIndexes.size === 1 && afterUnmatchedIndexes.size === 1) {
      const [i] = beforeUnmatchedIndexes
      const [j] = afterUnmatchedIndexes
      commitMatchedPair(i, j)
    } else if (beforeUnmatchedIndexes.size > 0 && afterUnmatchedIndexes.size > 0) {
      const comparedItems: ScoredCombinerPair[] = []

      for (const i of beforeArrayIndexes) {
        if (!beforeUnmatchedIndexes.has(i)) { continue }
        const beforeCombinerJso = beforeValue[i]
        for (const j of afterArrayIndexes) {
          if (!afterUnmatchedIndexes.has(j)) { continue }
          const afterCombinerJso = afterValue[j]

          const { diffs: trialDiffs } = compareCombinerItemsTrial(beforeCombinerJso, afterCombinerJso)
          if (!trialDiffs.length) {
            commitMatchedPair(i, j)
            break
          }
          comparedItems.push({
            before: i,
            after: j,
            incompatibleType: hasIncompatibleType(beforeCombinerJso, afterCombinerJso),
            dangerousCount: dangerousSeverityCount(trialDiffs),
            structuralCount: structuralDiffCount(trialDiffs),
            totalCount: trialDiffs.length,
          })
        }
      }

      comparedItems.sort((a, b) => {
        if (a.incompatibleType !== b.incompatibleType) {
          return a.incompatibleType ? 1 : -1
        }
        const dangerousSeverityDiff = a.dangerousCount - b.dangerousCount
        if (dangerousSeverityDiff !== 0) { return dangerousSeverityDiff }
        const structuralDiff = a.structuralCount - b.structuralCount
        if (structuralDiff !== 0) { return structuralDiff }
        const totalDiff = a.totalCount - b.totalCount
        // Reduce randomization when candidates have the same diff count
        return totalDiff !== 0 ? totalDiff : Math.abs(a.before - a.after) - Math.abs(b.before - b.after)
      })

      for (const compared of comparedItems) {
        if (!afterUnmatchedIndexes.has(compared.after) || !beforeUnmatchedIndexes.has(compared.before)) { continue }
        commitMatchedPair(compared.before, compared.after)
      }
    }
  } finally {
    reachedOpenCycle = openCycles.exit(openDepth)
    unregisterActiveCombiner(rootCache, beforeValue, afterValue, scope, ctxCustomScope)
  }

  const arrayMetaDiffEntries: DiffEntry<Diff>[] = []
  for (const j of afterUnmatchedIndexes.values()) {
    mergedCombinerJsoArray[j] = afterValue[j]
    const additionCustomScope = interner.mergeOrReuse(ctxCustomScope, patchAt?.({ path: [...path, j], afterJso: afterValue[j] }))
    const childCtx = createChildContext(ctx, j, undefined, j, additionCustomScope)
    const diffEntry = getOrCreateChildDiffAdd(options.diffUniquenessCache, childCtx)
    arrayMetaDiffEntries.push(diffEntry)
    diffs.add(diffEntry.diff)
  }

  const usedIndexesArray = onlyExistedArrayIndexes(mergedCombinerJsoArray)
  const from = Math.min(0, Math.min(...usedIndexesArray))
  const to = Math.max(...usedIndexesArray) + beforeArrayIndexes.length/*safe buffer*/
  const usedIndexes = new Set(usedIndexesArray)
  const freeIndexesArray = []
  for (let k = from; k <= to; k++) {
    if (!usedIndexes.has(k)) {
      freeIndexesArray.push(k)
    }
  }

  for (const i of beforeUnmatchedIndexes.values()) {
    const safeInsertIndex = freeIndexesArray.shift()!/*length enough*/
    mergedCombinerJsoArray[safeInsertIndex] = beforeValue[i]
    const removalCustomScope = interner.mergeOrReuse(ctxCustomScope, patchAt?.({ path: [...path, i], beforeJso: beforeValue[i] }))
    const childCtx = createChildContext(ctx, safeInsertIndex, i, undefined, removalCustomScope)
    const diffEntry = getOrCreateChildDiffRemove(options.diffUniquenessCache, childCtx)
    arrayMetaDiffEntries.push(diffEntry)
    diffs.add(diffEntry.diff)
  }
  addDiffObjectToContainer(mergedCombinerJsoArray, metaKey, arrayMetaDiffEntries)
  if (diffs.size === 0) {
    copySyntheticEmptySchemaAnyOfMark(afterValue, mergedCombinerJsoArray)
  }
  return {
    diffs: [...diffs],
    ownerDiffEntry: undefined,
    reachedOpenCycle,
    // When no diffs were found, reuse `afterValue` unless a branch reached an open ancestor:
    // that ancestor's diffs are recorded later and are reachable only through `mergedCombinerJsoArray`.
    //actually we don't make deep copy here and create "way to modify" original source. But fix not so trivial and performance expansive
    merged: diffs.size === 0 && !reachedOpenCycle ? afterValue : mergedCombinerJsoArray,
  }
}
