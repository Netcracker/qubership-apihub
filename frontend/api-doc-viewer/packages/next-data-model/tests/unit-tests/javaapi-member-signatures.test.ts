import { JavaMemberSignatures } from '../../src/shared/javaapi/member-signatures'

describe('Java field signatures', () => {
  it('separates the field type and name', () => {
    expect(JavaMemberSignatures.parseJavaFieldSignature('int count')).toEqual({ type: 'int', name: 'count' })
  })

  it('trims surrounding and extra inner whitespace in field and executable signatures', () => {
    expect(JavaMemberSignatures.parseJavaFieldSignature('  java.lang.String   API_PATH  ')).toEqual({
      type: 'java.lang.String',
      name: 'API_PATH',
    })
    expect(JavaMemberSignatures.parseJavaExecutableSignature('  java.lang.String   getName ( int )  ')).toEqual({
      returnType: 'java.lang.String',
      name: 'getName',
      parameterTypes: ['int'],
    })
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
    expect(JavaMemberSignatures.parseJavaExecutableSignature(signature)).toEqual({ returnType, name, parameterTypes })
  })

  // Erased signatures preserve array suffixes and binary names for nested classes.
  it('preserves array and nested class types in a method with two parameters', () => {
    expect(JavaMemberSignatures.parseJavaExecutableSignature('example.Mode$Entry[] entries(java.lang.String[], int)')).toEqual({
      returnType: 'example.Mode$Entry[]',
      name: 'entries',
      parameterTypes: ['java.lang.String[]', 'int'],
    })
  })

  it('returns an empty parameter list for a method without parameters', () => {
    expect(JavaMemberSignatures.parseJavaExecutableSignature('void clear()')).toEqual({
      returnType: 'void',
      name: 'clear',
      parameterTypes: [],
    })
  })

  it('keeps commas within nested generic parameters', () => {
    expect(JavaMemberSignatures.parseJavaExecutableSignature('void put(Map<String, List<Map<Long, Integer>>>, boolean)')).toEqual({
      returnType: 'void',
      name: 'put',
      parameterTypes: ['Map<String, List<Map<Long, Integer>>>', 'boolean'],
    })
  })

  it('parses a constructor without a return type', () => {
    expect(JavaMemberSignatures.parseJavaExecutableSignature('Mode(java.lang.String, int[])')).toEqual({
      returnType: undefined,
      name: 'Mode',
      parameterTypes: ['java.lang.String', 'int[]'],
    })
  })
})
