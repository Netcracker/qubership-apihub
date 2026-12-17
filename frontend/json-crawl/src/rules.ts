import type { CrawlChildType, CrawlPrefixRules, CrawlRules, CrawlRulesKey, JsonPath } from './types'

type MergedRuleViewCacheLevel3 = WeakMap<object, CrawlRules<Record<string, unknown>>>
type MergedRuleViewCacheLevel2 = WeakMap<object, MergedRuleViewCacheLevel3>
type MergedRuleViewCacheLevel1 = WeakMap<object, MergedRuleViewCacheLevel2>
type MergedRuleViewCacheLevel0 = WeakMap<object, MergedRuleViewCacheLevel1>
type GlobalMergedRuleViewCache = WeakMap<object, MergedRuleViewCacheLevel0>

const MISSING_RULE_PART: object = {}
const EMPTY_RULE_PART: Record<string, never> = {}

const prefixKeysCache = new WeakMap<object, string[]>()
const globalMergedRuleViews: GlobalMergedRuleViewCache = new WeakMap()
const nonGlobalMergedRuleViews: MergedRuleViewCacheLevel1 = new WeakMap()

/**
 * Resolves the effective rules for a child node by combining `'/**'`, `'/*'`,
 * `'/^'`, and exact-key matches in priority order.
 *
 * Prefix maps and rule fragments are cached by object identity, so callers must
 * treat rule objects as immutable once passed here and return new objects from
 * rule functions for dynamic cases. Cached merged views are frozen and shared
 * across calls.
 */
export const getNodeRules = <R extends {} = {}>(
  rules: CrawlRules<R> | undefined,
  key: PropertyKey,
  path: JsonPath,
  value: unknown,
): CrawlRules<R> | undefined => {
  if (!rules) {
    return
  }

  const keyString = key.toString()
  const rulesKey: CrawlRulesKey = `/${keyString}`

  const rawGlobalRules = rules['/**']
  const globalRules = (typeof rawGlobalRules === 'function' ? rawGlobalRules({ key, path: [...path], value }) : rawGlobalRules) as CrawlRules<R> | undefined
  const localRules = (typeof rules['/*'] === 'function' ? rules['/*']({ key, path: [...path], value }) : rules['/*']) as CrawlRules<R> | undefined

  // Extract and process prefix rules
  let prefixRules: CrawlRules<R> | undefined
  const rawPrefixRules = rules['/^']
  if (rawPrefixRules) {
    const prefixRulesMap = (typeof rawPrefixRules === 'function' ? rawPrefixRules({ key, path: [...path], value }) : rawPrefixRules) as CrawlPrefixRules<R> | undefined

    if (prefixRulesMap) {
      const longestPrefix = findLongestMatchingPrefix(prefixRulesMap, keyString)
      if (longestPrefix !== undefined) {
        const prefixRule = prefixRulesMap[longestPrefix]
        prefixRules = (typeof prefixRule === 'function' ? prefixRule({ key, path: [...path], value }) : prefixRule) as CrawlRules<R>
      }
    }
  }

  let node: CrawlChildType<R> | undefined
  if (rulesKey in rules) {
    node = rules[rulesKey] as CrawlChildType<R>
  } else if (!globalRules && !localRules && !prefixRules) {
    return
  }

  const matchedRules = (typeof node === 'function' ? node({ key, path: [...path], value }) : node) as CrawlRules<R> | undefined

  if (globalRules) {
    return getMergedGlobalRuleView(rawGlobalRules, globalRules, localRules, prefixRules, matchedRules)
  }

  if (!prefixRules && !localRules) {
    return matchedRules
  }
  if (!localRules && !matchedRules) {
    return prefixRules
  }
  if (!prefixRules && !matchedRules) {
    return localRules
  }

  return getMergedLocalRuleView(localRules, prefixRules, matchedRules)
}

export const mergeRules = <T extends {}, R extends {} = {}>(rules: CrawlRules<R>[]): CrawlRules<R> => {
  const _rules: any = {}

  const keys: Set<string> = rules.reduce((set, r) => {
    Object.keys(r).forEach((key) => set.add(key))
    return set
  }, new Set<string>())

  for (const key of keys.keys()) {
    const arr: any = rules.filter((v) => key in v)
    if (arr.length === 1) {
      _rules[key] = arr[0][key]
      continue
    }

    if (key.charAt(0) === '/') {
      // merge rules path
      _rules[key] = (path: JsonPath, state: T) => {
        const _arr = arr.map((v: any) => typeof v[key] === 'function' ? v[key](path, state) : v[key])
        return mergeRules(_arr)
      }
    } else {
      throw new Error(`Cannot merge rules. Duplicate key: ${key}. Rules should not have same Rule key`)
    }
  }

  return _rules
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

function findLongestMatchingPrefix(prefixRulesMap: object, key: string): string | undefined {
  let sortedPrefixes = prefixKeysCache.get(prefixRulesMap)
  if (!sortedPrefixes) {
    sortedPrefixes = Object.keys(prefixRulesMap)
      .filter((prefix) => prefix.length > 0)
      .sort((a, b) => b.length - a.length)
    prefixKeysCache.set(prefixRulesMap, sortedPrefixes)
  }
  for (let i = 0; i < sortedPrefixes.length; i++) {
    const prefix = sortedPrefixes[i]
    if (key.startsWith(prefix)) {
      return prefix
    }
  }
  return undefined
}

function getMergedGlobalRuleView<R extends {} = {}>(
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
      view = Object.freeze({
        '/**': rawGlobalRules,
        ...globalRules,
        ...(localRules ?? EMPTY_RULE_PART),
        ...(prefixRules ?? EMPTY_RULE_PART),
        ...(matchedRules ?? EMPTY_RULE_PART),
      }) as CrawlRules<R>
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
      view = Object.freeze({
        ...(localRules ?? EMPTY_RULE_PART),
        ...(prefixRules ?? EMPTY_RULE_PART),
        ...(matchedRules ?? EMPTY_RULE_PART),
      }) as CrawlRules<R>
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
