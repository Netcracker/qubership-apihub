import { JavaTypeNames } from '../../src/shared/javaapi/type-names'

describe('Java type names', () => {
  it('preserves trailing dollar signs such as Scala companion objects', () => {
    expect(JavaTypeNames.toJavaCanonicalTypeName('scala.Option$')).toBe('scala.Option$')
    expect(JavaTypeNames.toJavaSimpleTypeName('scala.Option$')).toBe('Option$')
    expect(JavaTypeNames.toJavaDisplayName('scala.Option$')).toBe('Option$')
    expect(JavaTypeNames.toJavaEnclosingClassName('scala.Option$')).toBeUndefined()
    expect(JavaTypeNames.toJavaCanonicalTypeName('scala.Outer$Companion$')).toBe('scala.Outer.Companion$')
    expect(JavaTypeNames.toJavaEnclosingClassName('scala.Outer$Companion$')).toBe('scala.Outer')
  })

  it.each([
    ['org.example.Outer$Inner[][]', 'org.example.Outer$Inner'],
    ['org.example.Outer$Inner...', 'org.example.Outer$Inner'],
    ['java.util.List<java.lang.String[]>[]', 'java.util.List<java.lang.String[]>'],
    ['java.util.List<java.lang.String[]>', 'java.util.List<java.lang.String[]>'],
  ])('strips only the outer array or varargs suffix from %s', (type, expected) => {
    expect(JavaTypeNames.toJavaBaseTypeName(type)).toBe(expected)
  })

  it.each([
    ['org.example.Outer$Inner[][]', 'Outer.Inner[][]'],
    ['org.example.Outer$Inner...', 'Outer.Inner...'],
    ['com$vendor.api.$Order$Entry', '$Order.Entry'],
    ['$Order', '$Order'],
    ['java.util.Map<com$vendor.$Key$Part, org.example.Value$Item>[]', 'Map<$Key.Part, Value.Item>[]'],
    ['java.util.List<org.example.Value$Item[]>...', 'List<Value.Item[]>...'],
  ])('simplifies the type %s while retaining its suffixes', (type, expected) => {
    expect(JavaTypeNames.toJavaSimpleTypeName(type)).toBe(expected)
  })

  it.each(['com$vendor.api.Order', 'com$vendor.api.$Order', '$Order'])(
    'has no enclosing class for %s',
    className => expect(JavaTypeNames.toJavaEnclosingClassName(className)).toBeUndefined(),
  )

  it('finds the enclosing generated class inside a package with a dollar sign', () => {
    expect(JavaTypeNames.toJavaEnclosingClassName('com$vendor.api.$Order$Entry')).toBe('com$vendor.api.$Order')
  })

  it('canonicalizes nested types while retaining dollars in package and leading name segments', () => {
    expect(JavaTypeNames.toJavaCanonicalTypeName('com$vendor.api.$Order$Entry[]')).toBe('com$vendor.api.$Order.Entry[]')
  })

  it('formats every qualified type in a member signature and preserves dollar signs in packages', () => {
    expect(JavaTypeNames.toJavaCanonicalTypeName(
      'com$vendor.api.Order$Entry[] findEntries(java.util.Map<com$vendor.$Key$Part, org.example.Value$Item>, int...)',
    )).toBe(
      'com$vendor.api.Order.Entry[] findEntries(java.util.Map<com$vendor.$Key.Part, org.example.Value.Item>, int...)',
    )
  })
})
