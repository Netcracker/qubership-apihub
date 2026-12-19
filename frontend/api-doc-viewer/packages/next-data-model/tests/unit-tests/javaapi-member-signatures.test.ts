import { parseJavaExecutableSignature, parseJavaFieldSignature } from '../../src/shared/javaapi/member-signatures'

describe('Java field signatures', () => {
  it('separates the field type and name', () => {
    expect(parseJavaFieldSignature('int count')).toEqual({ type: 'int', name: 'count' })
  })
})

describe('Java executable signatures', () => {
  // Incomplete declarations retain the available name, return type, and parameters.
  it.each([
    ['  void clear  ', 'void', 'clear', []],
    ['  Mode  ', undefined, 'Mode', []],
    ['void clear(java.lang.String, int', 'void', 'clear', ['java.lang.String', 'int']],
    ['void clear(', 'void', 'clear', []],
    ['void clear)(int', 'void', 'clear)', ['int']],
  ])('parses an incomplete declaration %s without truncating it', (signature, returnType, name, parameterTypes) => {
    expect(parseJavaExecutableSignature(signature)).toEqual({ returnType, name, parameterTypes })
  })

  // Erased signatures preserve array suffixes and binary names for nested classes.
  it('preserves array and nested class types in a method with two parameters', () => {
    expect(parseJavaExecutableSignature('example.Mode$Entry[] entries(java.lang.String[], int)')).toEqual({
      returnType: 'example.Mode$Entry[]',
      name: 'entries',
      parameterTypes: ['java.lang.String[]', 'int'],
    })
  })

  it('returns an empty parameter list for a method without parameters', () => {
    expect(parseJavaExecutableSignature('void clear()')).toEqual({
      returnType: 'void',
      name: 'clear',
      parameterTypes: [],
    })
  })

  it('parses a constructor without a return type', () => {
    expect(parseJavaExecutableSignature('Mode(java.lang.String, int[])')).toEqual({
      returnType: undefined,
      name: 'Mode',
      parameterTypes: ['java.lang.String', 'int[]'],
    })
  })
})
