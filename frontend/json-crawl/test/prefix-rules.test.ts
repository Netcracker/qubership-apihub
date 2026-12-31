import { crawl, syncCrawl } from '../src/crawl'
import { getNodeRules } from '../src/rules'
import { CrawlPrefixRules, CrawlRules } from '../src/types'
import { anyArrayKeys } from '../src/utils'

type TestRules = {
  rule?: string
  globalFlag?: boolean
  localFlag?: boolean
  prefixFlag?: boolean
  specificFlag?: boolean
  keyWas?: any
  valueWas?: any
}

describe('Prefix Rules', () => {
  it('should apply prefix rules when key starts with prefix', () => {
    const rules = {
      '/**': { rule: 'global' },
      '/*': { rule: 'local' },
      '/^': {
        'test': { rule: 'prefix' },
        'test_': { rule: 'specificPrefix' }
      },
      '/testSpecific': { rule: 'specific' }
    } as CrawlRules<TestRules>

    // Test exact match - should use specific rule (highest priority)
    const specificResult = getNodeRules(rules, 'testSpecific', ['testSpecific'], 'value')
    expect(specificResult!.rule).toBe('specific')

    // Test prefix match - should use prefix rule
    const prefixResult = getNodeRules(rules, 'testSomething', ['testSomething'], 'value')
    expect(prefixResult!.rule).toBe('prefix')

    // Test longest prefix wins
    const longestPrefixResult = getNodeRules(rules, 'test_something', ['test_something'], 'value')
    expect(longestPrefixResult!.rule).toBe('specificPrefix')

    // Test no prefix match - should use local rule (no specific rule defined)
    const noMatchResult = getNodeRules(rules, 'other', ['other'], 'value')
    expect(noMatchResult!.rule).toBe('local')
  })

  it('should propagate global rules correctly', () => {
    const rules = {
      '/**': { rule: 'global' },
      '/*': { rule: 'local' },
      '/testSpecific': { rule: 'specific' }
    } as CrawlRules<TestRules>

    const result = getNodeRules(rules, 'testSpecific', ['testSpecific'], 'value')
    expect(result).toEqual({
      '/**': { rule: 'global' },
      rule: 'specific'
    })
  })

  it('should handle empty prefix rules', () => {
    const rules = {
      '/*': { rule: 'local' },
      '/^': {}
    } as CrawlRules<TestRules>

    const result = getNodeRules(rules, 'testKey', ['testKey'], 'value')
    expect(result!.rule).toBe('local')
  })

  it('should ignore empty string prefixes', () => {
    const rules = {
      '/*': { rule: 'local' },
      '/^': {
        '': { rule: 'emptyPrefix' },
        'test': { rule: 'validPrefix' }
      }
    } as CrawlRules<TestRules>

    const result = getNodeRules(rules, 'testKey', ['testKey'], 'value')
    expect(result!.rule).toBe('validPrefix')
  })

  it('should handle functional prefix rules', () => {
    const rules = {
      '/*': { rule: 'local' },
      '/^': ({ key }) => ({
        'test': { rule: 'dynamicPrefix', keyWas: key }
      })
    } as CrawlRules<TestRules>

    const result = getNodeRules(rules, 'testDynamic', ['testDynamic'], 'value')
    expect(result).toEqual({
      rule: 'dynamicPrefix',
      keyWas: 'testDynamic'
    })
  })

  it('should handle functional individual prefix rule', () => {
    const rules = {
      '/*': { rule: 'local' },
      '/^': {
        'test': ({ key, value }) => ({ rule: 'dynamicRule', keyWas: key, valueWas: value })
      }
    } as CrawlRules<TestRules>

    const result = getNodeRules(rules, 'testValue', ['testValue'], 'someValue')
    expect(result).toEqual({
      rule: 'dynamicRule',
      keyWas: 'testValue',
      valueWas: 'someValue'
    })
  })

  it('memoizes merged rule views within a traversal while preserving rule priority and global propagation', async () => {
    const globalRule = { rule: 'global', globalFlag: true }
    const localRule = { rule: 'local', localFlag: true }
    const prefixRule = { rule: 'prefix', prefixFlag: true }
    const specificRule = { rule: 'specific', specificFlag: true }
    const rules = {
      '/**': globalRule,
      '/*': localRule,
      '/^': {
        'x-': prefixRule,
      },
      '/x-custom': specificRule,
    } as CrawlRules<TestRules>

    const syncSeen = new Map<PropertyKey, CrawlRules<TestRules> | undefined>()
    syncCrawl(
      { other1: 1, other2: 2, 'x-a': 3, 'x-b': 4, 'x-custom': 5 },
      ({ key, rules: nodeRules }) => {
        if (key !== undefined) {
          syncSeen.set(key, nodeRules)
        }
      },
      { rules },
    )

    expect(syncSeen.get('other1')).toBe(syncSeen.get('other2'))
    expect(syncSeen.get('other1')).toEqual({
      '/**': globalRule,
      rule: 'local',
      globalFlag: true,
      localFlag: true,
    })
    expect(syncSeen.get('x-a')).toBe(syncSeen.get('x-b'))
    expect(syncSeen.get('x-a')).toEqual({
      '/**': globalRule,
      rule: 'prefix',
      globalFlag: true,
      localFlag: true,
      prefixFlag: true,
    })
    expect(syncSeen.get('x-custom')).toEqual({
      '/**': globalRule,
      rule: 'specific',
      globalFlag: true,
      localFlag: true,
      prefixFlag: true,
      specificFlag: true,
    })

    const asyncSeen = new Map<PropertyKey, CrawlRules<TestRules> | undefined>()
    await crawl(
      { other1: 1, other2: 2 },
      ({ key, rules: nodeRules }) => {
        if (key !== undefined) {
          asyncSeen.set(key, nodeRules)
        }
      },
      { rules },
    )
    expect(asyncSeen.get('other1')).toBe(asyncSeen.get('other2'))
  })

  it('keeps dynamic global rule functions isolated per returned rule object within a traversal', () => {
    const firstGlobal = { rule: 'first', globalFlag: true }
    const secondGlobal = { rule: 'second', globalFlag: true }
    const globalFn = ({ value }: { value: unknown }) => (value === 1 ? firstGlobal : secondGlobal)
    const rules = {
      '/**': globalFn,
      '/*': { localFlag: true },
    } as CrawlRules<TestRules>

    const seen = new Map<PropertyKey, CrawlRules<TestRules> | undefined>()
    syncCrawl(
      { a: 1, b: 1, c: 2 },
      ({ key, rules: nodeRules }) => {
        if (key !== undefined) {
          seen.set(key, nodeRules)
        }
      },
      { rules },
    )

    expect(seen.get('a')).toBe(seen.get('b'))
    expect(seen.get('a')).not.toBe(seen.get('c'))
    expect(seen.get('a')?.['/**']).toBe(globalFn)
    expect(seen.get('a')?.rule).toBe('first')
    expect(seen.get('c')?.rule).toBe('second')
  })

  it('preserves subtree /** override over parent global rules', () => {
    const parentGlobal = { rule: 'parent', globalFlag: true }
    const childGlobal = { rule: 'child', globalFlag: false }
    const rules = {
      '/**': parentGlobal,
      '/nested': {
        '/**': childGlobal,
        specificFlag: true,
      },
    } as CrawlRules<TestRules>

    const nested = getNodeRules(rules, 'nested', ['nested'], {})
    expect(nested?.['/**']).toBe(childGlobal)
    expect(nested?.specificFlag).toBe(true)

    const grandchild = getNodeRules(nested, 'leaf', ['nested', 'leaf'], 'v')
    expect(grandchild).toEqual({
      '/**': childGlobal,
      rule: 'child',
      globalFlag: false,
    })
  })

  it('memoizes merged non-global rule views within a traversal without /**', () => {
    const rules = {
      '/*': { rule: 'local', localFlag: true },
      '/^': {
        'x-': { rule: 'prefix', prefixFlag: true },
      },
      '/x-exact': { rule: 'specific', specificFlag: true },
    } as CrawlRules<TestRules>

    const seen = new Map<PropertyKey, CrawlRules<TestRules> | undefined>()
    syncCrawl(
      { 'x-one': 1, 'x-two': 2, 'x-exact': 3 },
      ({ key, rules: nodeRules }) => {
        if (key !== undefined) {
          seen.set(key, nodeRules)
        }
      },
      { rules },
    )

    expect(seen.get('x-one')).toBe(seen.get('x-two'))
    expect(seen.get('x-one')).toEqual({
      rule: 'prefix',
      localFlag: true,
      prefixFlag: true,
    })
    expect(seen.get('x-exact')).toEqual({
      rule: 'specific',
      localFlag: true,
      prefixFlag: true,
      specificFlag: true,
    })
  })

  it('reflects in-place rule and prefix map updates across getNodeRules and separate traversals', () => {
    const prefixMap: CrawlPrefixRules<TestRules> = {
      'x-': { rule: 'short' },
    }
    const rules = {
      '/*': { rule: 'local' },
      '/^': prefixMap,
    } as CrawlRules<TestRules>

    expect(getNodeRules(rules, 'x-foo', ['x-foo'], 1)?.rule).toBe('short')

    const readRuleInCrawl = (keyToRead: string): string | undefined => {
      let matched: string | undefined
      syncCrawl({ [keyToRead]: 1 }, ({ key, rules: nodeRules }) => {
        if (key === keyToRead) {
          matched = nodeRules?.rule
        }
      }, { rules })
      return matched
    }

    expect(readRuleInCrawl('x-foo')).toBe('short')

    prefixMap['x-f'] = { rule: 'longer' }
    expect(getNodeRules(rules, 'x-foo', ['x-foo'], 1)?.rule).toBe('longer')
    expect(readRuleInCrawl('x-foo')).toBe('longer')

    delete prefixMap['x-f']
    expect(getNodeRules(rules, 'x-foo', ['x-foo'], 1)?.rule).toBe('short')
    expect(readRuleInCrawl('x-foo')).toBe('short')
  })

  it('returns numeric, negative, non-numeric, and symbol keys from anyArrayKeys', () => {
    const sym = Symbol('meta')
    const arr: unknown[] = []
    arr[0] = 'a'
    arr[3] = 'b'
    ;(arr as unknown as Record<PropertyKey, unknown>)['-2'] = 'neg'
    ;(arr as unknown as Record<PropertyKey, unknown>)['custom'] = 'str'
    ;(arr as unknown as Record<PropertyKey, unknown>)[sym] = 'symVal'

    expect(anyArrayKeys(arr)).toEqual([0, 3, -2, 'custom', sym])
  })

  it('reuses cached static resolutions per rule object and key without caching dynamic rule functions', () => {
    const childRules = {
      '/exact': ({ value }: { value: unknown }) => ({ rule: `exact-${String(value)}` }),
      '/^': {
        'dyn-': ({ value }: { value: unknown }) => ({ rule: `dyn-${String(value)}` }),
        'stat-': { rule: 'static-prefix' },
      },
      '/static': { rule: 'static-exact' },
    } as CrawlRules<TestRules>
    const rules = {
      '/*': childRules,
    } as CrawlRules<TestRules>

    const seen: Record<string, CrawlRules<TestRules> | undefined> = {}
    syncCrawl(
      {
        first: { static: 1, 'stat-a': 1, missing: 1, exact: 1, 'dyn-k': 1 },
        second: { static: 2, 'stat-a': 2, missing: 2, exact: 2, 'dyn-k': 2 },
      },
      ({ path, rules: nodeRules }) => {
        if (path.length === 2) {
          seen[`${String(path[0])}.${String(path[1])}`] = nodeRules
        }
      },
      { rules },
    )

    expect(seen['first.static']).toBe(seen['second.static'])
    expect(seen['first.stat-a']).toBe(seen['second.stat-a'])
    expect(seen['first.missing']).toBeUndefined()
    expect(seen['second.missing']).toBeUndefined()
    expect(seen['first.exact']?.rule).toBe('exact-1')
    expect(seen['second.exact']?.rule).toBe('exact-2')
    expect(seen['first.dyn-k']?.rule).toBe('dyn-1')
    expect(seen['second.dyn-k']?.rule).toBe('dyn-2')
  })
})