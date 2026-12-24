import { getNodeRules } from '@netcracker/qubership-apihub-json-crawl'
import { circularDeepEqual } from 'fast-equals'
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
  resolveCustomScopeProviders,
  risky,
  shareCustomScopeProviders,
} from '../core'
import type {
  CompareResolver,
  CompareScope,
  CustomScope,
  Diff,
  DiffEntry,
  InternalCompareOptions,
} from '../types'
import { isArray, isObject, onlyExistedArrayIndexes } from '../utils'
import {
  copyDescriptors,
  createEvaluationCacheService,
  EvaluationCacheService,
  JSON_SCHEMA_NODE_SYNTHETIC_TYPE_ANY,
  JSON_SCHEMA_NODE_SYNTHETIC_TYPE_NOTHING,
  JSON_SCHEMA_NODE_TYPE_INTEGER,
  JSON_SCHEMA_NODE_TYPE_NUMBER,
  JSON_SCHEMA_PROPERTY_TYPE,
} from '@netcracker/qubership-apihub-api-unifier'

type ActiveCombinersByCustomScope = Map<CustomScope, unknown[]>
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

const getActiveCombinerMerged = (
  rootCache: EvaluationCacheService,
  beforeArr: unknown[],
  afterArr: unknown[],
  scope: CompareScope,
  customScope: CustomScope,
): unknown[] | undefined =>
  activeCombinersByRootCache.get(rootCache)?.get(beforeArr)?.get(afterArr)?.get(scope)?.get(customScope)

const registerActiveCombiner = (
  rootCache: EvaluationCacheService,
  beforeArr: unknown[],
  afterArr: unknown[],
  scope: CompareScope,
  customScope: CustomScope,
  merged: unknown[],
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
  byCustomScope.set(customScope, merged)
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
  const activeMerged = getActiveCombinerMerged(rootCache, beforeValue, afterValue, scope, ctxCustomScope)
  if (activeMerged !== undefined) {
    return {
      diffs: [],
      ownerDiffEntry: undefined,
      merged: activeMerged,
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

  const compareCombinerItems = (beforeItem: unknown, afterItem: unknown) =>
    options.mergedJsoCache.cacheEvaluationResultByFootprint(
      [beforeItem, afterItem, scope, ctxCustomScope],
      ([b, a]) => nestedCompare(b, a, ctxCustomScope, { ...options, rules, compareScope: scope }),
      { diffs: [], ownerDiffEntry: undefined, merged: {} },
      (result, guard) => {
        guard.diffs.push(...result.diffs)
        if (isObject(guard.merged) && isObject(result.merged))
          guard.merged = copyDescriptors(guard.merged, result.merged)
        else
          guard.merged = result.merged
        return guard
      })

  const compareCombinerItemsTrial = (beforeItem: unknown, afterItem: unknown) => {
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

  registerActiveCombiner(rootCache, beforeValue, afterValue, scope, ctxCustomScope, mergedCombinerJsoArray)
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
          if (!circularDeepEqual(beforeItem, afterItem)) { continue }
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
  return {
    diffs: [...diffs],
    ownerDiffEntry: undefined,
    //actually we don't make deep copy here and create "way to modify" original source. But fix not so trivial and performance expansive
    merged: diffs.size === 0 ? afterValue : mergedCombinerJsoArray,
  }
}
