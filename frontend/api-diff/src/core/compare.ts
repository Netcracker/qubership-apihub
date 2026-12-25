import { anyArrayKeys, getNodeRules, JSON_ROOT_KEY, JsonPath, syncCrawl, SyncCrawlHook } from '@netcracker/qubership-apihub-json-crawl'

import {
  ChainItem,
  DEFAULT_OPTION_ORIGINS_FOR_DEFAULTS,
  denormalize,
  DenormalizeOptions,
  EvaluationCacheService,
  isDefaultValue,
  normalize,
  OriginsMetaRecord,
  pathItemToFullPath,
  resolveOrigins,
  resolveSpec,
} from '@netcracker/qubership-apihub-api-unifier'
import { deepEqual } from 'fast-equals'
import {
  AdapterContext,
  AdapterResolver,
  CompareContext,
  CompareResult,
  CompareRule,
  CompareScope,
  ContextInput,
  CustomScope,
  Diff,
  DiffAdd,
  DiffCallback,
  DiffEntry,
  DiffRemove,
  IGNORE_ADD_REMOVE_RULE,
  InternalCompareOptions,
  JsonNode,
  MergeState,
  NodeContext,
  ValueTransformer,
} from '../types'
import { isArray, isDiffAdd, isDiffRemove, isDiffReplace, isNumber, isObject, typeOf } from '../utils'
import { ANY_COMBINER_PATH, DiffAction, JSO_ROOT } from './constants'
import { EMPTY_CUSTOM_SCOPE, resolveCustomScopeProviders } from './customScope'
import { addDiffObjectToContainer, createDiffEntry, diffFactory, NEVER_KEY } from './diff'
import { arrayMappingResolver, objectMappingResolver } from './mapping'
import { reachUnknownOpenNode, resolveOpenCycles } from './openCycles'

const extractDeclarationPaths = (jso: Record<PropertyKey, unknown>, originMetaKey: symbol, property: PropertyKey): JsonPath[] => {
  const origins = resolveOrigins(jso, property, originMetaKey)
  if (!origins) {
    return []
  }
  return origins.map(leaf => pathItemToFullPath(leaf))
}

function createNodeContext(
  parentContext: NodeContext | undefined,
  jso: JsonNode,
  key: PropertyKey,
  value: unknown,
  options: InternalCompareOptions,
  root: unknown,
): NodeContext {
  let cachedPaths: JsonPath[] | undefined
  return {
    parentContext,
    key,
    get declarativePaths(): JsonPath[] {
      return (cachedPaths ??= extractDeclarationPaths(jso, options.originsFlag, key))
    },
    parent: jso,
    value: value,
    root: root,
  }
}

export const createContext = (data: ContextInput, options: InternalCompareOptions): CompareContext => {
  const {
    beforeJso,
    afterJso,
    root,
    afterKey,
    beforeKey,
    mergeKey,
    beforeValue,
    afterValue,
    rules,
    compareScope,
    parentContext,
    customScope,
    path,
  } = data
  return {
    parentContext: parentContext,
    scope: compareScope,
    before: createNodeContext(parentContext?.before, beforeJso, beforeKey, beforeValue, options, root.before[JSO_ROOT]),
    after: createNodeContext(parentContext?.after, afterJso, afterKey, afterValue, options, root.after[JSO_ROOT]),
    mergeKey,
    rules,
    options,
    customScope,
    path,
  }
}

export const createChildContext = (
  ctx: CompareContext,
  mergedKey: PropertyKey,
  beforeChildKey: PropertyKey | undefined,
  afterChildKey: PropertyKey | undefined,
  customScope: CustomScope = ctx.customScope,
): CompareContext => {
  const { before, after, rules, options, scope, path } = ctx
  const childKey = beforeChildKey ?? afterChildKey
  let beforeContext: NodeContext
  if (beforeChildKey !== undefined && isObject(before.value)) {
    beforeContext = createNodeContext(before, before.value, beforeChildKey, before.value[beforeChildKey], options, before.root)
  } else {
    beforeContext = {
      parentContext: before,
      declarativePaths: [],
      key: NEVER_KEY,
      value: undefined,
      parent: before?.value,
      root: before?.root,
    }
  }
  let afterContext: NodeContext
  if (afterChildKey !== undefined && isObject(after.value)) {
    afterContext = createNodeContext(after, after.value, afterChildKey, after.value[afterChildKey], options, after.root)
  } else {
    afterContext = {
      parentContext: after,
      declarativePaths: [],
      key: NEVER_KEY,
      value: undefined,
      parent: after?.value,
      root: after?.root,
    }
  }
  return {
    parentContext: ctx,
    before: beforeContext,
    after: afterContext,
    customScope,
    path: childKey === undefined ? path : [...path, childKey],
    mergeKey: mergedKey,
    rules: getNodeRules(
      rules,
      beforeChildKey ?? afterChildKey ?? NEVER_KEY,
      ANY_COMBINER_PATH,
      afterContext.value ?? beforeContext.value ?? undefined,
    ) ?? {},
    options,
    scope: scope,
  }
}

type OriginPathsKey = number | string

interface CompareCacheEntry {
  beforePathsKey: OriginPathsKey
  afterPathsKey: OriginPathsKey
  scope: CompareScope
  customScope: CustomScope
  result: ReusableMergeResult
}

// Most object pairs are compared once, while repeated primitive leaves (such as
// `type: "string"`) share one `(beforeValue, afterValue)` slot across the document.
// Promoting multi-entry slots to a Map keyed by declaration path pair keeps lookups
// O(1) instead of scanning every leaf linearly.
type CompareCacheSlot = CompareCacheEntry | Map<string, CompareCacheEntry[]>

const matchesCacheEntry = (
  entry: CompareCacheEntry,
  beforePathsKey: OriginPathsKey,
  afterPathsKey: OriginPathsKey,
  scope: CompareScope,
  customScope: CustomScope,
): boolean =>
  entry.beforePathsKey === beforePathsKey &&
  entry.afterPathsKey === afterPathsKey &&
  entry.scope === scope &&
  entry.customScope === customScope

const createPathsPairKey = (beforePathsKey: OriginPathsKey, afterPathsKey: OriginPathsKey): string =>
  `${beforePathsKey}/${afterPathsKey}`

interface CompareRuntimeCache {
  getOriginPathsKey(nodeCtx: NodeContext, originsFlag: symbol): OriginPathsKey
  getOrComputeMergeResult(
    beforeValue: unknown,
    afterValue: unknown,
    beforePathsKey: OriginPathsKey,
    afterPathsKey: OriginPathsKey,
    scope: CompareScope,
    customScope: CustomScope,
    evaluate: () => ReusableMergeResult,
  ): ReusableMergeResult
}

const runtimeCachesByComparison = new WeakMap<EvaluationCacheService, CompareRuntimeCache>()

function createCompareRuntimeCache(): CompareRuntimeCache {
  const chainToId = new WeakMap<ChainItem, number>()
  const childrenByNodeId: Map<string, number>[] = [new Map()]
  let nextPathId = 1

  const getChainId = (leaf: ChainItem): number => {
    const cached = chainToId.get(leaf)
    if (cached !== undefined) {
      return cached
    }
    const pending: ChainItem[] = []
    let cur: ChainItem | undefined = leaf
    let parentId = 0
    while (cur !== undefined) {
      const known = chainToId.get(cur)
      if (known !== undefined) {
        parentId = known
        break
      }
      pending.push(cur)
      cur = cur.parent
    }
    for (let i = pending.length - 1; i >= 0; i--) {
      const item = pending[i]
      if (parentId === 0 && item.parent === undefined && item.value === JSON_ROOT_KEY) {
        chainToId.set(item, 0)
        continue
      }
      const segment = String(item.value)
      const children = childrenByNodeId[parentId]
      let childId = children.get(segment)
      if (childId === undefined) {
        childId = nextPathId++
        children.set(segment, childId)
        childrenByNodeId.push(new Map())
      }
      chainToId.set(item, childId)
      parentId = childId
    }
    return parentId
  }

  const getOriginPathsKey = (nodeCtx: NodeContext, originsFlag: symbol): OriginPathsKey => {
    const parent = nodeCtx.parent
    if (!isObject(parent)) {
      return 0
    }
    const origins = resolveOrigins(parent, nodeCtx.key, originsFlag)
    if (!origins || origins.length === 0) {
      return 0
    }
    if (origins.length === 1) {
      return getChainId(origins[0])
    }
    const ids = new Array<number>(origins.length)
    for (let i = 0; i < origins.length; i++) {
      ids[i] = getChainId(origins[i])
    }
    ids.sort((a, b) => a - b)
    return ids.join(',')
  }

  const mergeCache = new Map<unknown, Map<unknown, CompareCacheSlot>>()

  const storeMergeResult = (
    beforeValue: unknown,
    afterValue: unknown,
    beforePathsKey: OriginPathsKey,
    afterPathsKey: OriginPathsKey,
    scope: CompareScope,
    customScope: CustomScope,
    result: ReusableMergeResult,
  ): void => {
    if (result.skipCache) {
      return
    }
    const newEntry: CompareCacheEntry = { beforePathsKey, afterPathsKey, scope, customScope, result }
    let byAfter = mergeCache.get(beforeValue)
    if (byAfter === undefined) {
      byAfter = new Map<unknown, CompareCacheSlot>()
      byAfter.set(afterValue, newEntry)
      mergeCache.set(beforeValue, byAfter)
      return
    }
    let slot = byAfter.get(afterValue)
    if (slot === undefined || (!(slot instanceof Map) && matchesCacheEntry(slot, beforePathsKey, afterPathsKey, scope, customScope))) {
      byAfter.set(afterValue, newEntry)
      return
    }
    if (!(slot instanceof Map)) {
      slot = new Map<string, CompareCacheEntry[]>([[createPathsPairKey(slot.beforePathsKey, slot.afterPathsKey), [slot]]])
      byAfter.set(afterValue, slot)
    }
    const pathsPairKey = createPathsPairKey(beforePathsKey, afterPathsKey)
    const entries = slot.get(pathsPairKey)
    if (entries === undefined) {
      slot.set(pathsPairKey, [newEntry])
      return
    }
    for (let i = 0; i < entries.length; i++) {
      if (matchesCacheEntry(entries[i], beforePathsKey, afterPathsKey, scope, customScope)) {
        entries[i] = newEntry
        return
      }
    }
    entries.push(newEntry)
  }

  const getOrComputeMergeResult = (
    beforeValue: unknown,
    afterValue: unknown,
    beforePathsKey: OriginPathsKey,
    afterPathsKey: OriginPathsKey,
    scope: CompareScope,
    customScope: CustomScope,
    evaluate: () => ReusableMergeResult,
  ): ReusableMergeResult => {
    const slot = mergeCache.get(beforeValue)?.get(afterValue)
    if (slot instanceof Map) {
      const entries = slot.get(createPathsPairKey(beforePathsKey, afterPathsKey))
      if (entries !== undefined) {
        for (let i = 0; i < entries.length; i++) {
          const entry = entries[i]
          if (matchesCacheEntry(entry, beforePathsKey, afterPathsKey, scope, customScope)) {
            return entry.result
          }
        }
      }
    } else if (slot !== undefined && matchesCacheEntry(slot, beforePathsKey, afterPathsKey, scope, customScope)) {
      return slot.result
    }
    const result = evaluate()
    storeMergeResult(beforeValue, afterValue, beforePathsKey, afterPathsKey, scope, customScope, result)
    return result
  }

  return {
    getOriginPathsKey,
    getOrComputeMergeResult,
  }
}

function resolveCompareRuntimeCache(mergedJsoCache: EvaluationCacheService): CompareRuntimeCache {
  let runtimeCache = runtimeCachesByComparison.get(mergedJsoCache)
  if (!runtimeCache) {
    runtimeCache = createCompareRuntimeCache()
    runtimeCachesByComparison.set(mergedJsoCache, runtimeCache)
  }
  return runtimeCache
}

const buildPathsIdentifier = (paths: JsonPath[]): string => {
  if (paths.length === 0) {
    return ''
  }
  if (paths.length === 1) {
    return paths[0].join('|')
  }
  return paths.map(path => path.join('|')).sort().join('\n')
}

export const getOrCreateChildDiffAdd = (diffUniquenessCache: EvaluationCacheService, childCtx: CompareContext) => {
  const diff = diffUniquenessCache.cacheEvaluationResultByFootprint<[
    unknown,
    string,
    CompareScope,
    typeof DiffAction.add,
    CustomScope
  ], DiffAdd>([
    childCtx.after.value,
    buildPathsIdentifier(childCtx.after.declarativePaths),
    childCtx.scope,
    DiffAction.add,
    childCtx.customScope,
  ], () => {
    return diffFactory.added(childCtx)
  }, {} as DiffAdd, (result, guard) => {
    Object.assign(guard, result)
    return guard
  })

  return createDiffEntry(childCtx, diff)
}

export const getOrCreateChildDiffRemove = (diffUniquenessCache: EvaluationCacheService, childCtx: CompareContext) => {
  const diff = diffUniquenessCache.cacheEvaluationResultByFootprint<[
    unknown,
    string,
    CompareScope,
    typeof DiffAction.remove,
    CustomScope
  ], DiffRemove>([
    childCtx.before.value,
    buildPathsIdentifier(childCtx.before.declarativePaths),
    childCtx.scope,
    DiffAction.remove,
    childCtx.customScope,
  ], () => {
    return diffFactory.removed(childCtx)
  }, {} as DiffRemove, (result, guard) => {
    Object.assign(guard, result)
    return guard
  })
  return createDiffEntry(childCtx, diff)
}

const adaptValues = (beforeJso: JsonNode, beforeKey: PropertyKey, afterJso: JsonNode, afterKey: PropertyKey, adapter: AdapterResolver[] | undefined, options: InternalCompareOptions) => {
  const beforeValue = beforeJso[beforeKey]
  const afterValue = afterJso[afterKey]
  if (!adapter) {
    return [beforeValue, afterValue]
  }
  let beforeValueAdapted = beforeValue
  let afterValueAdapted = afterValue
  const transformer: ValueTransformer = (value, transformId, f) => options.valueAdaptationCache.cacheEvaluationResultByFootprint<[typeof value, typeof transformId], unknown>([value, transformId], ([value]) => f(value))
  const beforeCtx: AdapterContext<unknown> = {
    transformer,
    options,
    valueOrigins: resolveOrigins(beforeJso, beforeKey, options.originsFlag),
  }
  const afterCtx: AdapterContext<unknown> = {
    transformer,
    options,
    valueOrigins: resolveOrigins(afterJso, afterKey, options.originsFlag),
  }
  adapter?.forEach((f) => {
    beforeValueAdapted = f(beforeValueAdapted, afterValueAdapted, beforeCtx)
    afterValueAdapted = f(afterValueAdapted, beforeValueAdapted, afterCtx)
  })
  return [beforeValueAdapted, afterValueAdapted]
}
const useMergeFactory = (onDiff: DiffCallback, options: InternalCompareOptions): SyncCrawlHook<MergeState, CompareRule> => {
  const { metaKey } = options
  const { patchAt, interner } = resolveCustomScopeProviders(options)
  const runtimeCache = resolveCompareRuntimeCache(options.mergedJsoCache)
  const openCycles = resolveOpenCycles(options.mergedJsoCache)
  const beforeActiveAncestors = new Map<unknown, NodeContext>()
  const afterActiveAncestors = new Map<unknown, NodeContext>()
  // A nested crawl reports the zero-length path for its own root, where an answer meant for the document
  // would overwrite what the combiner was reached under
  const rootIsNotTheDocument = options.nestedCustomScope !== undefined
  const diffs: Set<Diff> = new Set()
  const activeSubtreeDiffsStack: Set<Diff>[] = []
  const addDiff: (diff: Diff) => void = (diff) => {
    for (let i = 0; i < activeSubtreeDiffsStack.length; i++) {
      activeSubtreeDiffsStack[i].add(diff)
    }
    const oldSize = diffs.size
    diffs.add(diff)
    if (diffs.size !== oldSize)
      onDiff(diff)
  }
  const hook: SyncCrawlHook<MergeState, CompareRule> = (crawlContext) => {
    const { rules = {}, state, value, key: unsafeKey } = crawlContext
    const {
      adapter,
      compare,
      mapping,
      ignoreKeyDifference,
      ignoreDifference,
      syntheticDiffs: mappingSyntheticDiffsPostProcessor,
      newCompareScope,
    } = rules
    const {
      keyMap,
      beforeJso,
      afterJso,
      mergedJso,
      diffUniquenessCache,
      createdMergedJso,
      compareScope,
      customScope: parentCustomScope,
    } = state

    if (typeof unsafeKey === 'symbol') {
      //compare meta not designed. But possible
      return { done: true }
    }

    const beforeKey = unsafeKey ?? (isArray(beforeJso) ? +Object.keys(keyMap).pop()! : Object.keys(keyMap).pop())
    const afterKey = keyMap[beforeKey]
    const mergeKey = isArray(mergedJso) && isNumber(beforeKey) ? beforeKey : afterKey //gitleaks:allow //THIS IS VERY FRAGILE. Cause this logic duplicate this line mergedJsoValue[keyInMerge] = afterValue[keyInAfter]

    // skip if node was removed
    if (!(beforeKey in keyMap)) {
      //actually we don't make deep copy here and create "way to modify" original source
      mergedJso[beforeKey] = value
      // remove case- cleanup firstReferenceKeyProperty if required
      if (!options.retainFirstReferenceKeyProperty && options.firstReferenceKeyProperty && isObject(value)) {
        delete (value as Record<PropertyKey, unknown>)[options.firstReferenceKeyProperty]
      }
      return { done: true }
    }

    // ignoreDifference: suppress the diff for this node and its whole subtree.
    // Done at hook entry — before any diff is created and before descending — so
    // no child crawl happens and no add/remove/replace/rename diff is emitted for
    // the node or anything below it. The merged document stays structurally
    // complete by adopting the after-value (the node is mapped here, i.e. present
    // on both sides; whole-node add/remove is decided by the parent mapping and is
    // intentionally out of scope for this flag — see plan §9b/T0.2).
    if (ignoreDifference) {
      mergedJso[mergeKey] = afterJso[afterKey]
      return { done: true }
    }

    const [
      beforeValueAdapted,
      afterValueAdapted,
    ] = adaptValues(beforeJso, beforeKey, afterJso, afterKey, adapter, options)

    // Equal primitive leaves without custom comparators or scope providers emit no diffs and have no children.
    if (
      !compare &&
      !patchAt &&
      (ignoreKeyDifference || beforeKey === afterKey) &&
      !isObject(beforeValueAdapted) &&
      !isObject(afterValueAdapted) &&
      beforeValueAdapted === afterValueAdapted
    ) {
      mergedJso[mergeKey] = afterValueAdapted
      return { done: true }
    }

    const computedCustomScope = interner.mergeOrReuse(
      parentCustomScope,
      rootIsNotTheDocument && crawlContext.path.length === 0
        ? undefined
        : patchAt?.({ path: crawlContext.path, beforeJso: beforeValueAdapted, afterJso: afterValueAdapted }),
    )

    const ctx = createContext({
      ...state,
      beforeValue: beforeValueAdapted,
      afterValue: afterValueAdapted,
      afterKey,
      beforeKey,
      mergeKey,
      rules,
      compareScope: newCompareScope ?? compareScope,
      customScope: computedCustomScope,
      path: crawlContext.path,
    }, options)

    const beforeCanonicalCtx = isObject(ctx.before.value)
      ? (beforeActiveAncestors.get(ctx.before.value) ?? ctx.before)
      : ctx.before
    const afterCanonicalCtx = isObject(ctx.after.value)
      ? (afterActiveAncestors.get(ctx.after.value) ?? ctx.after)
      : ctx.after

    const beforeDeclarativePathsKey = runtimeCache.getOriginPathsKey(beforeCanonicalCtx, options.originsFlag)
    const afterDeclarativePathsKey = runtimeCache.getOriginPathsKey(afterCanonicalCtx, options.originsFlag)

    let computedFresh = false
    const reuseResult: ReusableMergeResult = runtimeCache.getOrComputeMergeResult(
      ctx.before.value,
      ctx.after.value,
      beforeDeclarativePathsKey,
      afterDeclarativePathsKey,
      ctx.scope,
      computedCustomScope,
      () => {
        computedFresh = true
        const beforeValue = ctx.before.value
        const afterValue = ctx.after.value
        let renamedEntry: DiffEntry<Diff> | undefined
        if (!ignoreKeyDifference && beforeKey !== afterKey) {
          renamedEntry = createDiffEntry(ctx, diffFactory.renamed(ctx))
          addDiff(renamedEntry.diff)
          addDiffObjectToContainer(mergedJso, metaKey, [renamedEntry])
        }
        const compared = compare?.(ctx)//adaptedValues
        if (compared) {
          const { diffs: customComparedDiffs, ownerDiffEntry: ownerDiff, merged, skipCache, reachedOpenCycle } = compared
          customComparedDiffs.forEach(diff => addDiff(diff))
          //how we prevent doubling for diff. Cause compare can already found nested diffs. Need more clear contract anf fix
          return {
            diffsToPullUp: ownerDiff ? [ownerDiff] : [],
            emittedDiffs: customComparedDiffs,
            mergedValue: merged,
            renamedEntry,
            skipCache,
            reachedOpenCycle,
          } satisfies ReusableMergeResult
        }

        // types are different
        if (typeOf(beforeValue) !== typeOf(afterValue)) {
          const diffEntry = createDiffEntry(ctx, diffFactory.replaced(ctx))
          addDiff(diffEntry.diff)
          return {
            diffsToPullUp: [diffEntry],
            emittedDiffs: [diffEntry.diff],
            mergedValue: afterValue,
            renamedEntry,
          } satisfies ReusableMergeResult
        }

        // compare objects or arrays
        if (isObject(beforeValue) && isObject(afterValue)) {
          const mergedJsoValue: JsonNode = isArray(beforeValue) ? [] as JsonNode<number> : {} as JsonNode<string | symbol>
          const mapKeys = mapping ?? (isArray(beforeValue) ? arrayMappingResolver : objectMappingResolver)
          const mappingData = mapKeys(beforeValue as any, afterValue as any, ctx)

          // Adding synthetic diffs if necessary
          mappingSyntheticDiffsPostProcessor?.(mappingData, beforeValue, afterValue)

          const {
            added: addedKeys,
            removed: removedKeys,
            mapped: mappedKeys,
          } = mappingData

          const jsoDiffEntries: DiffEntry<Diff>[] = []
          const keyToRemove = removedKeys
            .filter(key => !isDefaultValue(beforeValue, key, options.defaultsFlag))
          const keysToAdd = addedKeys
            .filter(key => !isDefaultValue(afterValue, key, options.defaultsFlag))

          let once = false
          const exitHook = () => {
            if (once) {
              return
            }
            once = true

            // ignoreAddRemove on the child rule drops the diff only. A removed child is still
            // merged by the crawl (the removed-node branch of the hook), an added one below.
            keyToRemove.forEach((keyToBefore) => {
              const removalPath = [...crawlContext.path, keyToBefore]
              const removalCustomScope = interner.mergeOrReuse(computedCustomScope, patchAt?.({ path: removalPath, beforeJso: beforeValue[keyToBefore] }))
              const childCtx = createChildContext(ctx, keyToBefore, keyToBefore, undefined, removalCustomScope)
              if (!childCtx.rules[IGNORE_ADD_REMOVE_RULE]) {
                jsoDiffEntries.push(getOrCreateChildDiffRemove(diffUniquenessCache, childCtx))
              }
            })

            keysToAdd.forEach((keyInAfter) => {
              const additionPath = [...crawlContext.path, keyInAfter]
              // `afterValue[keyInAfter]`, not the container: a provider inspecting an added value must
              // see the value itself
              const additionCustomScope = interner.mergeOrReuse(computedCustomScope, patchAt?.({ path: additionPath, afterJso: afterValue[keyInAfter] }))
              const keyInMerge = isArray(mergedJsoValue) ? mergedJsoValue.length : keyInAfter
              const childCtx = createChildContext(ctx, keyInMerge, undefined, keyInAfter, additionCustomScope)
              if (!childCtx.rules[IGNORE_ADD_REMOVE_RULE]) {
                jsoDiffEntries.push(getOrCreateChildDiffAdd(diffUniquenessCache, childCtx))
              }
              mergedJsoValue[keyInMerge] = afterValue[keyInAfter]
              // add case- cleanup firstReferenceKeyProperty if required
              if (!options.retainFirstReferenceKeyProperty && options.firstReferenceKeyProperty && isObject(afterValue[keyInAfter])) {
                delete (afterValue[keyInAfter] as Record<PropertyKey, unknown>)[options.firstReferenceKeyProperty]
              }
            })

            jsoDiffEntries.forEach(e => addDiff(e.diff))
            addDiffObjectToContainer(mergedJsoValue, metaKey, jsoDiffEntries)

            // merge case- keep firstReferenceKeyProperty if required
            if (
              options.retainFirstReferenceKeyProperty &&
              options.firstReferenceKeyProperty &&
              !isArray(mergedJsoValue) &&
              isObject(afterValue)
            ) {
              const firstRefKey = (afterValue as Record<PropertyKey, unknown>)[options.firstReferenceKeyProperty]
              if (firstRefKey !== undefined) {
                mergedJsoValue[options.firstReferenceKeyProperty] = firstRefKey
              }
            }
          }

          return {
            mergedValue: mergedJsoValue,
            nextValue: beforeValue,
            nextMappedKeys: mappedKeys,
            exitHook,
            renamedEntry,
          } satisfies ReusableMergeResult
        }

        const diffsToPullUp: DiffEntry<Diff>[] = []
        const emittedDiffs: Diff[] = []
        const res: LeafReusableMergeResult = {
          mergedValue: afterValue,
          diffsToPullUp,
          emittedDiffs,
          renamedEntry,
        }
        if (beforeValue !== afterValue) {
          const diffEntry = createDiffEntry(ctx, diffFactory.replaced(ctx))
          diffsToPullUp.push(diffEntry)
          emittedDiffs.push(diffEntry.diff)
          addDiff(diffEntry.diff)
        }
        return res
      })
    mergedJso[mergeKey] = reuseResult.mergedValue
    if (!computedFresh && reuseResult.reachedOpenCycle) {
      reachUnknownOpenNode(openCycles)
    }
    if (!computedFresh && reuseResult.renamedEntry && !ignoreKeyDifference && beforeKey !== afterKey) {
      addDiff(reuseResult.renamedEntry.diff)
      addDiffObjectToContainer(mergedJso, metaKey, [reuseResult.renamedEntry])
    }
    if ('diffsToPullUp' in reuseResult) {
      addDiffObjectToContainer(mergedJso, metaKey, reuseResult.diffsToPullUp)
      if (!computedFresh) {
        for (let i = 0; i < reuseResult.emittedDiffs.length; i++) {
          addDiff(reuseResult.emittedDiffs[i])
        }
      }
    }
    if ('nextValue' in reuseResult) {
      const mergedValue = reuseResult.mergedValue as JsonNode /*safe cause it only happens for object*/
      if (createdMergedJso.has(mergedValue)) {
        if (reuseResult.subtreeDiffs !== undefined) {
          for (let i = 0; i < reuseResult.subtreeDiffs.length; i++) {
            addDiff(reuseResult.subtreeDiffs[i])
          }
        } else if (reuseResult.openDepth !== undefined) {
          openCycles.reach(reuseResult.openDepth)
        }
        return { done: true }
      }
      createdMergedJso.add(mergedValue)
      const ownSubtreeDiffs = new Set<Diff>()
      const openDepth = openCycles.enter()
      reuseResult.openDepth = openDepth
      activeSubtreeDiffsStack.push(ownSubtreeDiffs)
      const trackBeforeAncestor = isObject(beforeValueAdapted) && !beforeActiveAncestors.has(beforeValueAdapted)
      const trackAfterAncestor = isObject(afterValueAdapted) && !afterActiveAncestors.has(afterValueAdapted)
      if (trackBeforeAncestor) {
        beforeActiveAncestors.set(beforeValueAdapted, ctx.before)
      }
      if (trackAfterAncestor) {
        afterActiveAncestors.set(afterValueAdapted, ctx.after)
      }
      const baseExitHook = reuseResult.exitHook
      const wrappedExitHook = () => {
        try {
          baseExitHook()
        } finally {
          activeSubtreeDiffsStack.pop()
          reuseResult.subtreeDiffs = [...ownSubtreeDiffs]
          reuseResult.openDepth = undefined
          reuseResult.reachedOpenCycle = openCycles.exit(openDepth)
          if (trackBeforeAncestor) {
            beforeActiveAncestors.delete(beforeValueAdapted)
          }
          if (trackAfterAncestor) {
            afterActiveAncestors.delete(afterValueAdapted)
          }
        }
      }
      const childState: MergeState = {
        ...crawlContext.state,
        parentContext: ctx,
        keyMap: reuseResult.nextMappedKeys,
        beforeJso: beforeValueAdapted as JsonNode/*safe cause it only happens for object*/,
        afterJso: afterValueAdapted as JsonNode/*safe cause it only happens for object*/,
        mergedJso: mergedValue,
        compareScope: newCompareScope ?? compareScope,
        customScope: computedCustomScope,
      }
      return { value: reuseResult.nextValue, state: childState, exitHook: wrappedExitHook }
    } else {
      return { done: true }
    }

  }
  return hook
}

function denormalizeWithDiffsSave(merged: unknown, options: InternalCompareOptions & DenormalizeOptions): unknown {
  const dirty: Set<unknown> = new Set()
  if (options.metaKey !== undefined && isObject(merged)) {
    const metaKey = options.metaKey
    const parents: Map<unknown, unknown[]> = new Map([[merged, []]])
    const stack: unknown[] = [merged]
    const queue: unknown[] = []
    while (stack.length) {
      const node = stack.pop() as Record<PropertyKey, unknown>
      if (metaKey in node) { dirty.add(node); queue.push(node) }
      for (const k of Reflect.ownKeys(node)) {
        if (k === metaKey || options.ignoreSymbols?.includes(k as symbol) || k === options.originsFlag || k === options.defaultsFlag) { continue }
        const child = node[k]
        if (!isObject(child)) { continue }
        const known = parents.get(child)
        if (known) { known.push(node) } else { parents.set(child, [node]); stack.push(child) }
      }
    }
    while (queue.length) { for (const p of parents.get(queue.pop()) ?? []) { if (!dirty.has(p)) { dirty.add(p); queue.push(p) } } }
  }
  const lastPath: PropertyKey[] = []
  const lastNodes: unknown[] = [merged]
  const resolveContainer = (path: JsonPath): Record<PropertyKey, unknown> | undefined => {
    const containerLen = path.length - 1
    const maxCommon = Math.min(lastPath.length, containerLen)
    let commonLen = 0
    while (commonLen < maxCommon && lastPath[commonLen] === path[commonLen]) {
      commonLen++
    }
    let current: unknown = lastNodes[commonLen]
    for (let i = commonLen; i < containerLen; i++) {
      const segment = path[i]
      lastPath[i] = segment
      if (current !== undefined && isObject(current) && segment in current) {
        current = current[segment]
      } else {
        current = undefined
      }
      lastNodes[i + 1] = current
    }
    lastPath.length = containerLen
    lastNodes.length = containerLen + 1
    return isObject(current) ? current : undefined
  }
  return denormalize(merged,
    {
      ...options,
      source: merged,
      ...(options.metaKey !== undefined ? {
        skip: (_value: unknown, path: JsonPath) => {
          const metaKey = options.metaKey!
          if (path.length === 0) {
            return false
          }
          const key = path[path.length - 1]
          const jso = resolveContainer(path)
          if (jso !== undefined) {
            const diffs = jso[metaKey] as Record<PropertyKey, unknown> | undefined
            if (isObject(diffs) && key in diffs) {
              return true
            }
          }
          // Look up the property in the merged graph against the precomputed dirty set.
          const original = jso !== undefined ? (jso as Record<PropertyKey, unknown>)[key] : undefined
          return isObject(original) && dirty.has(original)
        },
      } as DenormalizeOptions : {}),
    },
  )
}

interface SavedNormalizedDiffValues {
  beforeValue?: unknown
  afterValue?: unknown
}

function cloneNormalizedValue(root: unknown, cloned: Map<object, unknown>): unknown {
  if (!isObject(root)) {
    return root
  }
  const existingRoot = cloned.get(root)
  if (existingRoot !== undefined) {
    return existingRoot
  }
  const rootCopy: Record<PropertyKey, unknown> = Array.isArray(root) ? ([] as unknown as Record<PropertyKey, unknown>) : {}
  cloned.set(root, rootCopy)
  const srcStack: Array<Record<PropertyKey, unknown>> = [root as Record<PropertyKey, unknown>]
  const dstStack: Array<Record<PropertyKey, unknown>> = [rootCopy]
  while (srcStack.length > 0) {
    const src = srcStack.pop()!
    const dst = dstStack.pop()!
    const keys = Array.isArray(src) ? anyArrayKeys(src) : Reflect.ownKeys(src)
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i]
      const child = src[key]
      if (!isObject(child)) {
        dst[key] = child
        continue
      }
      let childCopy = cloned.get(child)
      if (childCopy === undefined) {
        childCopy = Array.isArray(child) ? [] : {}
        cloned.set(child, childCopy)
        srcStack.push(child as Record<PropertyKey, unknown>)
        dstStack.push(childCopy as Record<PropertyKey, unknown>)
      }
      dst[key] = childCopy
    }
  }
  return rootCopy
}

function snapshotAndDetachNormalizedDiffValues(
  rawDiffs: Diff[],
  beforeValueNormalizedProperty?: symbol,
  afterValueNormalizedProperty?: symbol,
): SavedNormalizedDiffValues[] | undefined {
  if ((!beforeValueNormalizedProperty && !afterValueNormalizedProperty) || rawDiffs.length === 0) {
    return undefined
  }
  const cloned = new Map<object, unknown>()
  const saved: SavedNormalizedDiffValues[] = new Array(rawDiffs.length)
  for (let i = 0; i < rawDiffs.length; i++) {
    const diff = rawDiffs[i]
    const entry: SavedNormalizedDiffValues = {}
    if (isDiffAdd(diff)) {
      if (afterValueNormalizedProperty && diff[afterValueNormalizedProperty] !== undefined) {
        entry.afterValue = cloneNormalizedValue(diff[afterValueNormalizedProperty], cloned)
        delete diff[afterValueNormalizedProperty]
      }
    } else if (isDiffRemove(diff)) {
      if (beforeValueNormalizedProperty && diff[beforeValueNormalizedProperty] !== undefined) {
        entry.beforeValue = cloneNormalizedValue(diff[beforeValueNormalizedProperty], cloned)
        delete diff[beforeValueNormalizedProperty]
      }
    } else if (isDiffReplace(diff)) {
      if (afterValueNormalizedProperty && diff[afterValueNormalizedProperty] !== undefined) {
        entry.afterValue = cloneNormalizedValue(diff[afterValueNormalizedProperty], cloned)
        delete diff[afterValueNormalizedProperty]
      }
      if (beforeValueNormalizedProperty && diff[beforeValueNormalizedProperty] !== undefined) {
        entry.beforeValue = cloneNormalizedValue(diff[beforeValueNormalizedProperty], cloned)
        delete diff[beforeValueNormalizedProperty]
      }
    }
    saved[i] = entry
  }
  return saved
}

function restoreNormalizedValuesToDenormalizedDiff(
  denormalizedDiffs: Diff[],
  savedValues: SavedNormalizedDiffValues[] | undefined,
  beforeValueNormalizedProperty?: symbol,
  afterValueNormalizedProperty?: symbol,
): void {
  if (!savedValues) {
    return
  }
  for (let i = 0; i < denormalizedDiffs.length && i < savedValues.length; i++) {
    const denormalizedDiff = denormalizedDiffs[i]
    const saved = savedValues[i]
    if (isDiffAdd(denormalizedDiff)) {
      if (afterValueNormalizedProperty && saved.afterValue !== undefined) {
        denormalizedDiff[afterValueNormalizedProperty] = saved.afterValue
      }
    } else if (isDiffRemove(denormalizedDiff)) {
      if (beforeValueNormalizedProperty && saved.beforeValue !== undefined) {
        denormalizedDiff[beforeValueNormalizedProperty] = saved.beforeValue
      }
    } else if (isDiffReplace(denormalizedDiff)) {
      if (beforeValueNormalizedProperty && saved.beforeValue !== undefined) {
        denormalizedDiff[beforeValueNormalizedProperty] = saved.beforeValue
      }
      if (afterValueNormalizedProperty && saved.afterValue !== undefined) {
        denormalizedDiff[afterValueNormalizedProperty] = saved.afterValue
      }
    }
  }
}

export const compare = (before: unknown, after: unknown, options: InternalCompareOptions): CompareResult => {
  // Ensure inlineRefsFlag is always set so combinersCompareResolver can use ref-based matching.
  // If the caller already provides one we reuse it; otherwise we create an internal symbol.
  const effectiveOptions: InternalCompareOptions = options.inlineRefsFlag
    ? options
    : { ...options, inlineRefsFlag: Symbol('inline-refs') }

  const beforeSpec = resolveSpec(before)
  const afterSpec = resolveSpec(after)

  const beforeFullyResolved = normalize(before, {
    ...effectiveOptions,
    source: options.beforeSource,
  })
  const afterFullyResolved = normalize(after, {
    ...effectiveOptions,
    source: options.afterSource,
  })

  // validateOrigins(beforeFullyResolved, options.originsFlag, {
  //   ...before as Record<PropertyKey, unknown>,
  //   ...(options.beforeSource ?? before) as Record<PropertyKey, unknown>,
  // })
  // validateOrigins(afterFullyResolved, options.originsFlag, {
  //   ...after as Record<PropertyKey, unknown>,
  //   ...(options.afterSource ?? after) as Record<PropertyKey, unknown>,
  // })

  const rawDiffs: Diff[] = []
  const onDiff: DiffCallback = diff => rawDiffs.push(diff)
  let merged = compareInternal(beforeFullyResolved, afterFullyResolved, onDiff, effectiveOptions)
  if (effectiveOptions.normalizedResult) {
    return {
      diffs: rawDiffs,
      ownerDiffEntry: undefined,
      merged,
    }
  }
  const savedNormalizedValues = snapshotAndDetachNormalizedDiffValues(
    rawDiffs,
    effectiveOptions.beforeValueNormalizedProperty,
    effectiveOptions.afterValueNormalizedProperty,
  )

  const diffFlags = Symbol('diffs')
  if (isObject(merged)) {
    merged[diffFlags] = rawDiffs
  }

  const beforeSpecType = beforeSpec.type
  const afterSpecType = afterSpec.type
  // The merged tree can contain values originating from both documents.
  // If before/after spec types differ, a single denormalization pass may only correctly interpret one side,
  // so we run it twice forcing each spec type to make diffs readable.
  // TODO(api-diff): Denormalizing `merged` and `merged[diffFlags]` (`rawDiffs`) with `mutateInPlace: true` shares one
  // in-place cycle-tracking set across both trees. When `allowNotValidSyntheticChanges` is false (the public `apiDiff`
  // default), a cyclic native-`any` schema skipped under `merged` can remain uncollapsed inside `diff.afterValue`, so
  // `JSON.stringify(diffs)` throws `TypeError: Converting circular structure to JSON`.
  // Reproducer: compare an OpenAPI 3.0 schema where `additionalProperties: false` or
  // `additionalProperties: { type: 'string' }` is removed from `{ type: 'object' }` using
  // `{ validate: true, unify: true, liftCombiners: true }`. With `mutateInPlace: false`, `afterValue` collapses to
  // `{ type: 'array', items: {} }` without cycles.
  // Product builds in `api-processor` always set `allowNotValidSyntheticChanges: true`, so they are unaffected.
  // Fix options: denormalize `rawDiffs` with its own visited set, or disable `mutateInPlace` when
  // `!effectiveOptions.allowNotValidSyntheticChanges`.
  const denormalizeOptions: InternalCompareOptions & DenormalizeOptions = {
    ...effectiveOptions,
    mutateInPlace: true,
  }
  if (beforeSpecType === afterSpecType) {
    merged = denormalizeWithDiffsSave(merged, denormalizeOptions)
  } else {
    for (const forceRulesForSpecVersion of [beforeSpecType, afterSpecType]) {
      merged = denormalizeWithDiffsSave(merged, { ...denormalizeOptions, forceRulesForSpecVersion })
    }
  }

  let denormalizedDiffs: Diff[] = rawDiffs
  if (isObject(merged)) {
    denormalizedDiffs = merged[diffFlags] as Diff[]
    delete merged[diffFlags]
  }
  // validateDiffs(denormalizedDiffs)
  restoreNormalizedValuesToDenormalizedDiff(
    denormalizedDiffs,
    savedNormalizedValues,
    effectiveOptions.beforeValueNormalizedProperty,
    effectiveOptions.afterValueNormalizedProperty,
  )
  return {
    diffs: denormalizedDiffs,
    ownerDiffEntry: undefined,
    merged,
  }
}

/**
 * Compares a subtree of the document the caller is already traversing, the items of a combiner. The custom
 * scope it was reached under is a parameter rather than an option, so it cannot be left out: without it
 * the crawl would ask the providers about its own root and take an answer meant for the document.
 */
export const nestedCompare = (
  before: unknown,
  after: unknown,
  reachedUnder: CustomScope,
  options: InternalCompareOptions,
): CompareResult => {
  const diffs: Diff[] = []
  const openCycles = resolveOpenCycles(options.mergedJsoCache)
  const openDepth = openCycles.enter()
  let merged: CompareResult['merged']
  let reachedOpenCycle = false
  try {
    merged = compareInternal(before, after, (diff) => diffs.push(diff), { ...options, nestedCustomScope: reachedUnder })
  } finally {
    reachedOpenCycle = openCycles.exit(openDepth)
  }
  return { merged, diffs, ownerDiffEntry: undefined, reachedOpenCycle }
}

const compareInternal = (before: unknown, after: unknown, onDiff: DiffCallback, options: InternalCompareOptions): CompareResult['merged'] => {
  const root: MergeState['root'] = {
    before: { [JSO_ROOT]: before },
    after: { [JSO_ROOT]: after },
    merged: {},
  }

  const beforeRootJso = root.before
  const afterRootJso = root.after

  // The crawl asks about the root as it visits it, so the context starts empty here
  const customScope = options.nestedCustomScope ?? EMPTY_CUSTOM_SCOPE

  if (!isObject(beforeRootJso) || !isObject(afterRootJso)) {
    // TODO
    throw new Error('Not ready to compare primitive')
  }
  const hook = useMergeFactory(onDiff, options)
  const rootState: MergeState = {
    parentContext: undefined,
    mergedJso: root.merged,
    beforeJso: beforeRootJso,
    afterJso: afterRootJso,
    keyMap: { [JSO_ROOT]: JSO_ROOT },
    root,
    mergedJsoCache: options.mergedJsoCache,
    diffUniquenessCache: options.diffUniquenessCache,
    createdMergedJso: options.createdMergedJso,
    compareScope: options.compareScope,
    customScope,
  }
  syncCrawl<MergeState, CompareRule>(before, [hook], { state: rootState, rules: options.rules })
  return root.merged[JSO_ROOT]
}

interface BaseReusableMergeResult {
  mergedValue: unknown
  renamedEntry?: DiffEntry<Diff>
  skipCache?: boolean
  reachedOpenCycle?: boolean
}

interface LeafReusableMergeResult extends BaseReusableMergeResult {
  diffsToPullUp: DiffEntry<Diff>[]
  emittedDiffs: Diff[]
}

interface ContinueReusableMergeResult extends BaseReusableMergeResult {
  nextMappedKeys: Record<PropertyKey, PropertyKey>
  nextValue: unknown
  exitHook: () => void
  subtreeDiffs?: Diff[]
  openDepth?: number
}

type ReusableMergeResult = LeafReusableMergeResult | ContinueReusableMergeResult

interface OriginTreeItem {
  value: ChainItem
  children: Record<PropertyKey, OriginTreeItem>
}

const validateDiffs: (diffs: Diff[]) => void = diffs => diffs.forEach(diff => {
  let beforeDeclarationPaths: JsonPath[] | undefined = undefined
  let afterDeclarationPaths: JsonPath[] | undefined = undefined
  switch (diff.action) {
    case DiffAction.add:
      afterDeclarationPaths = diff.afterDeclarationPaths
      break
    case DiffAction.remove:
      beforeDeclarationPaths = diff.beforeDeclarationPaths
      break
    case DiffAction.replace:
      afterDeclarationPaths = diff.afterDeclarationPaths
      beforeDeclarationPaths = diff.beforeDeclarationPaths
      break
    case DiffAction.rename:
      afterDeclarationPaths = diff.afterDeclarationPaths
      beforeDeclarationPaths = diff.beforeDeclarationPaths
  }
  const checkPaths: (paths: JsonPath[], strict: boolean) => void = (paths) => {
    if (paths.length === 0) {
      console.log(`[DECLARATIVE STACK PROBLEM] found empty diff declaration paths`, diff)
    }
    paths.forEach(path => {
      if (path.length === 0) {
        console.log(`[DECLARATIVE STACK PROBLEM] found empty diff declaration path`, diff)
      }
    })
  }
  if (beforeDeclarationPaths) {
    checkPaths(beforeDeclarationPaths, afterDeclarationPaths === undefined)
  }
  if (afterDeclarationPaths) {
    checkPaths(afterDeclarationPaths, beforeDeclarationPaths === undefined)
  }
})

const validateOrigins: (schema: unknown, originsFlag: symbol, source: unknown) => void = (schema, originsFlag, source) => {
  const cycleGuard: Set<unknown> = new Set()
  const originsTree: Record<PropertyKey, OriginTreeItem> = {}
  const getKeyValue = (obj: unknown, path: JsonPath): unknown | undefined => {
    let value: unknown = obj
    for (const key of path) {
      if (isObject(value) && key in value) {
        value = value[key]
      } else {
        return undefined
      }
      if (value === undefined) { return }
    }
    return value
  }

  syncCrawl(schema, ({ key, path, value }) => {
    if (!isObject(value)) {
      return { done: true }
    }
    if (typeof key === 'symbol') {
      return { done: true }
    }
    if (cycleGuard.has(value)) {
      return { done: true }
    }
    cycleGuard.add(value)
    //resolveOrigins() DO NOT USE!!!! cause it can contains bugs

    const recordCandidate = value[originsFlag]
    const originsRecord = recordCandidate as OriginsMetaRecord ?? {}
    const keys = (isArray(value) ? anyArrayKeys(value) : Reflect.ownKeys(value)).filter(key => typeof key !== 'symbol').map(key => key.toString())
    if (keys.length > 0) {
      if (!isObject(recordCandidate)) {
        console.log(`[DECLARATIVE STACK PROBLEM] missing origins record. ${path.join('/')}`)
        return { done: true }
      }
    }

    const used = new Set(Reflect.ownKeys(originsRecord).map(key => key.toString()))
    for (const key of keys) {
      if (!(key in originsRecord)) {
        console.log(`[DECLARATIVE STACK PROBLEM] missing property '${key}' in origins record. ${path.join('/')}`)
        continue
      }
      const leafs = originsRecord[key]
      if (!isArray(leafs)) {
        console.log(`[DECLARATIVE STACK PROBLEM] '${key}' origins is not an array. ${path.join('/')}`)
        continue
      }
      if (deepEqual(leafs, DEFAULT_OPTION_ORIGINS_FOR_DEFAULTS)) {
        used.delete(key)
        continue
      }
      if (leafs.length === 0) {
        console.log(`[DECLARATIVE STACK PROBLEM] '${key}' origins is empty array. ${path.join('/')}`)
        continue
      }
      used.delete(key)
      const declarationPaths = leafs.map(leaf => {
        const paths: ChainItem[] = []
        let pathItem: ChainItem | undefined = leaf
        while (pathItem) {
          paths.push(pathItem)
          pathItem = pathItem.parent
        }
        return paths.reverse()
      })
      //check tree
      for (const declarationPath of declarationPaths) {
        let root = originsTree
        for (const chainItem of declarationPath) {
          let treeItem = root[chainItem.value]
          if (!isObject(treeItem)) {
            treeItem = { value: chainItem, children: {} }
            root[chainItem.value] = treeItem
          }
          if (treeItem.value !== chainItem) {
            console.log(`[DECLARATIVE STACK PROBLEM] '${key}' duplicate origins detected. ${pathItemToFullPath(chainItem).join('/')} . ${path.join('/')}`)
          }
          root = treeItem.children
        }
        const declarationPathAsJsonPath = declarationPath.map(item => item.value)
        const val = getKeyValue(source, declarationPathAsJsonPath)
        if (val === undefined) {
          console.log(`[DECLARATIVE STACK PROBLEM] '${key}' broken declaration path. ${declarationPathAsJsonPath.join('/')} . ${path.join('/')}`)
        }
      }
    }
    if (used.size !== 0) {
      console.log(`[DECLARATIVE STACK PROBLEM] '${key}' found extra fields. ${path.join('/')}`)
    }
  })
}
