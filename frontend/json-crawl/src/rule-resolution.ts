import type { CrawlChildType, CrawlPrefixRules, CrawlRules, CrawlRulesKey, JsonPath } from './types'

type MergedRuleViewCacheLevel3 = WeakMap<object, CrawlRules<Record<string, unknown>>>
type MergedRuleViewCacheLevel2 = WeakMap<object, MergedRuleViewCacheLevel3>
type MergedRuleViewCacheLevel1 = WeakMap<object, MergedRuleViewCacheLevel2>
type MergedRuleViewCacheLevel0 = WeakMap<object, MergedRuleViewCacheLevel1>
type GlobalMergedRuleViewCache = WeakMap<object, MergedRuleViewCacheLevel0>

type StaticRuleByKeyCache = WeakMap<object, Map<PropertyKey, CrawlRules<Record<string, unknown>> | undefined>>

export interface RuleResolutionCache {
  readonly prefixKeys: WeakMap<object, string[]>
  readonly globalViews: GlobalMergedRuleViewCache
  readonly nonGlobalViews: MergedRuleViewCacheLevel1
  readonly staticRuleByKey: StaticRuleByKeyCache
}

const MISSING_RULE_PART: object = {}
const EMPTY_RULE_PART: Record<string, never> = {}

export function createRuleResolutionCache(): RuleResolutionCache {
  return {
    prefixKeys: new WeakMap(),
    globalViews: new WeakMap(),
    nonGlobalViews: new WeakMap(),
    staticRuleByKey: new WeakMap(),
  }
}

export function resolveNodeRules<R extends {} = {}>(
  rules: CrawlRules<R> | undefined,
  key: PropertyKey,
  path: JsonPath,
  value: unknown,
  cache?: RuleResolutionCache,
): CrawlRules<R> | undefined {
  if (!rules) {
    return
  }

  let keyCache: Map<PropertyKey, CrawlRules<Record<string, unknown>> | undefined> | undefined
  if (cache) {
    keyCache = cache.staticRuleByKey.get(rules)
    if (keyCache !== undefined && keyCache.has(key)) {
      return keyCache.get(key) as CrawlRules<R> | undefined
    }
  }

  const keyString = key.toString()
  const rulesKey: CrawlRulesKey = `/${keyString}`

  const rawGlobalRules = rules['/**']
  const globalIsFn = typeof rawGlobalRules === 'function'
  const globalRules = (globalIsFn ? rawGlobalRules({ key, path: [...path], value }) : rawGlobalRules) as CrawlRules<R> | undefined

  const rawLocalRules = rules['/*']
  const localIsFn = typeof rawLocalRules === 'function'
  const localRules = (localIsFn ? rawLocalRules({ key, path: [...path], value }) : rawLocalRules) as CrawlRules<R> | undefined

  // Extract and process prefix rules
  let prefixRules: CrawlRules<R> | undefined
  let prefixIsFn = false
  const rawPrefixRules = rules['/^']
  if (rawPrefixRules) {
    const prefixMapIsFn = typeof rawPrefixRules === 'function'
    if (prefixMapIsFn) {
      prefixIsFn = true
    }
    const prefixRulesMap = (prefixMapIsFn ? rawPrefixRules({ key, path: [...path], value }) : rawPrefixRules) as CrawlPrefixRules<R> | undefined

    if (prefixRulesMap) {
      const longestPrefix = findLongestMatchingPrefix(prefixRulesMap, keyString, cache)
      if (longestPrefix !== undefined) {
        const prefixRule = prefixRulesMap[longestPrefix]
        if (typeof prefixRule === 'function') {
          prefixIsFn = true
          prefixRules = prefixRule({ key, path: [...path], value }) as CrawlRules<R>
        } else {
          prefixRules = prefixRule as CrawlRules<R>
        }
      }
    }
  }

  let node: CrawlChildType<R> | undefined
  let matchedIsFn = false
  if (rulesKey in rules) {
    node = rules[rulesKey] as CrawlChildType<R>
    matchedIsFn = typeof node === 'function'
  } else if (!globalRules && !localRules && !prefixRules) {
    if (cache && !globalIsFn && !localIsFn && !prefixIsFn) {
      storeStaticRule(cache, rules, keyCache, key, undefined)
    }
    return
  }

  const matchedRules = (matchedIsFn ? (node as (ctx: { key: PropertyKey; path: JsonPath; value: unknown }) => CrawlRules<R> | undefined)({ key, path: [...path], value }) : node) as CrawlRules<R> | undefined
  const canCacheStatic = cache !== undefined && !globalIsFn && !localIsFn && !prefixIsFn && !matchedIsFn

  let resolved: CrawlRules<R> | undefined
  if (globalRules) {
    if (cache) {
      resolved = getMergedGlobalRuleView(cache.globalViews, rawGlobalRules, globalRules, localRules, prefixRules, matchedRules)
    } else {
      resolved = {
        '/**': rawGlobalRules,
        ...globalRules,
        ...(localRules ?? EMPTY_RULE_PART),
        ...(prefixRules ?? EMPTY_RULE_PART),
        ...(matchedRules ?? EMPTY_RULE_PART),
      } as CrawlRules<R>
    }
  } else if (!prefixRules && !localRules) {
    resolved = matchedRules
  } else if (cache) {
    if (!localRules && !matchedRules) {
      resolved = prefixRules
    } else if (!prefixRules && !matchedRules) {
      resolved = localRules
    } else {
      resolved = getMergedLocalRuleView(cache.nonGlobalViews, localRules, prefixRules, matchedRules)
    }
  } else {
    resolved = {
      ...(localRules ?? EMPTY_RULE_PART),
      ...(prefixRules ?? EMPTY_RULE_PART),
      ...(matchedRules ?? EMPTY_RULE_PART),
    } as CrawlRules<R>
  }

  if (canCacheStatic) {
    storeStaticRule(cache, rules, keyCache, key, resolved as CrawlRules<Record<string, unknown>> | undefined)
  }
  return resolved
}

function storeStaticRule(
  cache: RuleResolutionCache,
  rules: object,
  keyCache: Map<PropertyKey, CrawlRules<Record<string, unknown>> | undefined> | undefined,
  key: PropertyKey,
  resolved: CrawlRules<Record<string, unknown>> | undefined,
): void {
  let target = keyCache
  if (!target) {
    target = new Map()
    cache.staticRuleByKey.set(rules, target)
  }
  target.set(key, resolved)
}

function isWeakMapKey(value: unknown): value is object {
  return (typeof value === 'object' && value !== null) || typeof value === 'function'
}

function getOrCreateWeakMap<V extends WeakMap<object, unknown>>(
  cache: WeakMap<object, V>,
  key: object,
): V {
  let subCache = cache.get(key)
  if (!subCache) {
    subCache = new WeakMap() as V
    cache.set(key, subCache)
  }
  return subCache
}

function findLongestMatchingPrefix(
  prefixRulesMap: object,
  key: string,
  cache?: RuleResolutionCache,
): string | undefined {
  if (cache) {
    let sortedPrefixes = cache.prefixKeys.get(prefixRulesMap)
    if (!sortedPrefixes) {
      sortedPrefixes = Object.keys(prefixRulesMap)
        .filter((prefix) => prefix.length > 0)
        .sort((a, b) => b.length - a.length)
      cache.prefixKeys.set(prefixRulesMap, sortedPrefixes)
    }
    for (let i = 0; i < sortedPrefixes.length; i++) {
      const prefix = sortedPrefixes[i]
      if (key.startsWith(prefix)) {
        return prefix
      }
    }
    return undefined
  }

  let longestPrefix: string | undefined
  const prefixes = Object.keys(prefixRulesMap)
  for (let i = 0; i < prefixes.length; i++) {
    const prefix = prefixes[i]
    if (
      prefix.length > 0 &&
      key.startsWith(prefix) &&
      (longestPrefix === undefined || prefix.length > longestPrefix.length)
    ) {
      longestPrefix = prefix
    }
  }
  return longestPrefix
}

function getMergedGlobalRuleView<R extends {} = {}>(
  globalMergedRuleViews: GlobalMergedRuleViewCache,
  rawGlobalRules: unknown,
  globalRules: CrawlRules<R>,
  localRules: CrawlRules<R> | undefined,
  prefixRules: CrawlRules<R> | undefined,
  matchedRules: CrawlRules<R> | undefined,
): CrawlRules<R> {
  const localKey = localRules ?? MISSING_RULE_PART
  const prefixKey = prefixRules ?? MISSING_RULE_PART
  const matchedKey = matchedRules ?? MISSING_RULE_PART

  if (
    isWeakMapKey(rawGlobalRules) &&
    isWeakMapKey(globalRules) &&
    isWeakMapKey(localKey) &&
    isWeakMapKey(prefixKey) &&
    isWeakMapKey(matchedKey)
  ) {
    const byGlobal = getOrCreateWeakMap(globalMergedRuleViews, rawGlobalRules)
    const byLocal = getOrCreateWeakMap(byGlobal, globalRules)
    const byPrefix = getOrCreateWeakMap(byLocal, localKey)
    const byMatched = getOrCreateWeakMap(byPrefix, prefixKey)
    let view = byMatched.get(matchedKey) as CrawlRules<R> | undefined
    if (!view) {
      view = {
        '/**': rawGlobalRules,
        ...globalRules,
        ...(localRules ?? EMPTY_RULE_PART),
        ...(prefixRules ?? EMPTY_RULE_PART),
        ...(matchedRules ?? EMPTY_RULE_PART),
      } as CrawlRules<R>
      byMatched.set(matchedKey, view as CrawlRules<Record<string, unknown>>)
    }
    return view
  }

  return {
    '/**': rawGlobalRules,
    ...globalRules,
    ...(localRules ?? EMPTY_RULE_PART),
    ...(prefixRules ?? EMPTY_RULE_PART),
    ...(matchedRules ?? EMPTY_RULE_PART),
  } as CrawlRules<R>
}

function getMergedLocalRuleView<R extends {} = {}>(
  nonGlobalMergedRuleViews: MergedRuleViewCacheLevel1,
  localRules: CrawlRules<R> | undefined,
  prefixRules: CrawlRules<R> | undefined,
  matchedRules: CrawlRules<R> | undefined,
): CrawlRules<R> {
  const localKey = localRules ?? MISSING_RULE_PART
  const prefixKey = prefixRules ?? MISSING_RULE_PART
  const matchedKey = matchedRules ?? MISSING_RULE_PART

  if (isWeakMapKey(localKey) && isWeakMapKey(prefixKey) && isWeakMapKey(matchedKey)) {
    const byPrefix = getOrCreateWeakMap(nonGlobalMergedRuleViews, localKey)
    const byMatched = getOrCreateWeakMap(byPrefix, prefixKey)
    let view = byMatched.get(matchedKey) as CrawlRules<R> | undefined
    if (!view) {
      view = {
        ...(localRules ?? EMPTY_RULE_PART),
        ...(prefixRules ?? EMPTY_RULE_PART),
        ...(matchedRules ?? EMPTY_RULE_PART),
      } as CrawlRules<R>
      byMatched.set(matchedKey, view as CrawlRules<Record<string, unknown>>)
    }
    return view
  }

  return {
    ...(localRules ?? EMPTY_RULE_PART),
    ...(prefixRules ?? EMPTY_RULE_PART),
    ...(matchedRules ?? EMPTY_RULE_PART),
  } as CrawlRules<R>
}
