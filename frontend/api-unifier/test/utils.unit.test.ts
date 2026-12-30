import { createEvaluationCacheService, parsePointer } from '../src'
import { mergeValues } from '../src/resolvers'

describe('utils unit tests', function () {
  test('mergeValues', () => {
    expect(mergeValues({ a: 1 }, { b: 2 })).toEqual({ a: 1, b: 2 })
    expect(mergeValues([1], [2])).toEqual([1, 2])
  })

  describe('parsePointer', () => {
    test('decodes escaped segments and returns an empty array for empty pointers', () => {
      expect(parsePointer('')).toEqual([])
      expect(parsePointer('/components/schemas/Pet~1Dog~0Cat%20v1')).toEqual([
        'components',
        'schemas',
        'Pet/Dog~Cat v1',
      ])
    })

    test('returns a fresh copy on each call so caller mutations do not poison the cache', () => {
      const pointer = '/components/schemas/Order'
      const first = parsePointer(pointer)
      first.shift()
      first.push('mutated')

      const second = parsePointer(pointer)
      expect(second).toEqual(['components', 'schemas', 'Order'])
      expect(second).not.toBe(first)
    })

    test('does not cache malformed pointers that throw URIError', () => {
      expect(() => parsePointer('/%E0%A4%A')).toThrow(URIError)
      expect(() => parsePointer('/%E0%A4%A')).toThrow(URIError)
    })

    test('caches pointers up to 256 characters and skips caching longer pointers', () => {
      const atLimit = '/' + 'a'.repeat(255)
      const overLimit = '/' + 'b'.repeat(256)
      expect(atLimit).toHaveLength(256)
      expect(overLimit).toHaveLength(257)

      const decodeSpy = jest.spyOn(globalThis, 'decodeURIComponent')
      try {
        expect(parsePointer(atLimit)).toEqual(['a'.repeat(255)])
        const callsAfterFirstAtLimit = decodeSpy.mock.calls.length
        expect(callsAfterFirstAtLimit).toBeGreaterThan(0)

        expect(parsePointer(atLimit)).toEqual(['a'.repeat(255)])
        expect(decodeSpy.mock.calls.length).toBe(callsAfterFirstAtLimit)

        expect(parsePointer(overLimit)).toEqual(['b'.repeat(256)])
        const callsAfterFirstOverLimit = decodeSpy.mock.calls.length
        expect(callsAfterFirstOverLimit).toBeGreaterThan(callsAfterFirstAtLimit)

        expect(parsePointer(overLimit)).toEqual(['b'.repeat(256)])
        expect(decodeSpy.mock.calls.length).toBeGreaterThan(callsAfterFirstOverLimit)
      } finally {
        decodeSpy.mockRestore()
      }
    })
  })

  describe('createEvaluationCacheService', () => {
    test('keys entries by object reference identity rather than structural equality', () => {
      const cache = createEvaluationCacheService()
      const first = { type: 'object' }
      const second = { type: 'object' }
      let evaluations = 0

      const result1 = cache.cacheEvaluationResultByFootprint([first, 'scope'], () => ++evaluations)
      const result2 = cache.cacheEvaluationResultByFootprint([first, 'scope'], () => ++evaluations)
      const result3 = cache.cacheEvaluationResultByFootprint([second, 'scope'], () => ++evaluations)

      expect(result1).toBe(1)
      expect(result2).toBe(1)
      expect(result3).toBe(2)
    })

    test('deduplicates array footprints keeping rightmost occurrences for both small and large arrays', () => {
      const cache = createEvaluationCacheService()
      const items = Array.from({ length: 10 }, (_, idx) => ({ idx }))
      let evaluations = 0

      const smallFirst = cache.cacheEvaluationResultByFootprint([items[0], items[1], items[0]], () => ++evaluations)
      const smallCollapsed = cache.cacheEvaluationResultByFootprint([items[1], items[0]], () => ++evaluations)
      const smallReordered = cache.cacheEvaluationResultByFootprint([items[0], items[1]], () => ++evaluations)
      expect(smallFirst).toBe(1)
      expect(smallCollapsed).toBe(1)
      expect(smallReordered).toBe(2)

      const largeWithDupes = [...items, items[2]]
      const largeCollapsed = [items[0], items[1], items[3], items[4], items[5], items[6], items[7], items[8], items[9], items[2]]
      const largeFirst = cache.cacheEvaluationResultByFootprint(largeWithDupes, () => ++evaluations)
      const largeSecond = cache.cacheEvaluationResultByFootprint(largeCollapsed, () => ++evaluations)
      expect(largeFirst).toBe(3)
      expect(largeSecond).toBe(3)
    })
  })
})
