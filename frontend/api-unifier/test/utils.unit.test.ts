import { parsePointer } from '../src'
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
  })
})
