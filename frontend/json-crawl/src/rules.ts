import type { CrawlRules, JsonPath } from './types'
import { resolveNodeRules } from './rule-resolution'

export const getNodeRules = <R extends {} = {}>(
  rules: CrawlRules<R> | undefined,
  key: PropertyKey,
  path: JsonPath,
  value: unknown,
): CrawlRules<R> | undefined => {
  return resolveNodeRules(rules, key, path, value)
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
