import { getNodeRules } from '../src/rules'
import { CrawlRules } from '../src/types'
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

  it('memoizes merged rule views while preserving rule priority and global propagation', () => {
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

    const first = getNodeRules(rules, 'x-custom', ['x-custom'], 'a')
    const second = getNodeRules(rules, 'x-custom', ['x-custom'], 'b')

    expect(first).toBe(second)
    expect(Object.isFrozen(first)).toBe(true)
    expect(first).toEqual({
      '/**': globalRule,
      rule: 'specific',
      globalFlag: true,
      localFlag: true,
      prefixFlag: true,
      specificFlag: true,
    })

    const localFirst = getNodeRules(rules, 'other1', ['other1'], 1)
    const localSecond = getNodeRules(rules, 'other2', ['other2'], 2)
    expect(localFirst).toBe(localSecond)
    expect(localFirst).toEqual({
      '/**': globalRule,
      rule: 'local',
      globalFlag: true,
      localFlag: true,
    })
  })

  it('keeps dynamic global rule functions isolated per returned rule object', () => {
    const firstGlobal = { rule: 'first', globalFlag: true }
    const secondGlobal = { rule: 'second', globalFlag: true }
    const globalFn = ({ value }: { value: unknown }) => (value === 1 ? firstGlobal : secondGlobal)
    const rules = {
      '/**': globalFn,
      '/*': { localFlag: true },
    } as CrawlRules<TestRules>

    const view1a = getNodeRules(rules, 'a', ['a'], 1)
    const view1b = getNodeRules(rules, 'b', ['b'], 1)
    const view2 = getNodeRules(rules, 'a', ['a'], 2)

    expect(view1a).toBe(view1b)
    expect(view1a).not.toBe(view2)
    expect(view1a?.['/**']).toBe(globalFn)
    expect(view1a?.rule).toBe('first')
    expect(view2?.rule).toBe('second')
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

  it('memoizes merged non-global rule views without /**', () => {
    const rules = {
      '/*': { rule: 'local', localFlag: true },
      '/^': {
        'x-': { rule: 'prefix', prefixFlag: true },
      },
      '/x-exact': { rule: 'specific', specificFlag: true },
    } as CrawlRules<TestRules>

    const first = getNodeRules(rules, 'x-exact', ['x-exact'], 'v1')
    const second = getNodeRules(rules, 'x-exact', ['x-exact'], 'v2')
    expect(first).toBe(second)
    expect(Object.isFrozen(first)).toBe(true)
    expect(first).toEqual({
      rule: 'specific',
      localFlag: true,
      prefixFlag: true,
      specificFlag: true,
    })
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
})