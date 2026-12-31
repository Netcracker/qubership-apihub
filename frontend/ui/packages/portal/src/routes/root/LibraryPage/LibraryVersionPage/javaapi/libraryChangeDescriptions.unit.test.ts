import type { LibraryChangeDto } from '@portal/entities/libraries'

import {
  describeJavaApiElementChanges,
  JAPICMP_TYPE_CODE_WORD,
  toLibraryChangeDescriptions,
} from './libraryChangeDescriptions'

describe('Java API change descriptions', () => {
  // japicmp 0.26.1 codes produce descriptions for the supplied element kind and subject.
  test.each([
    [JAPICMP_TYPE_CODE_WORD, 'class \'Type\'', 'CLASS_NOW_ABSTRACT', '[Changed] class \'Type\' is now abstract'],
    [
      JAPICMP_TYPE_CODE_WORD,
      'class \'Type\'',
      'CLASS_NOW_CHECKED_EXCEPTION',
      '[Changed] class \'Type\' is now a checked exception',
    ],
    [JAPICMP_TYPE_CODE_WORD, 'class \'Type\'', 'SUPERCLASS_REMOVED', '[Removed] superclass of class \'Type\''],
    [
      JAPICMP_TYPE_CODE_WORD,
      'interface \'Type\'',
      'INTERFACE_ADDED',
      '[Added] superinterface of interface \'Type\'',
    ],
    [
      'METHOD',
      'method \'clear()\'',
      'METHOD_NOW_THROWS_CHECKED_EXCEPTION',
      '[Changed] method \'clear()\' now throws a checked exception',
    ],
    [
      JAPICMP_TYPE_CODE_WORD,
      'class \'Type\'',
      'METHOD_ABSTRACT_ADDED_IN_SUPERCLASS',
      '[Added] abstract method in the superclass of class \'Type\'',
    ],
    [
      JAPICMP_TYPE_CODE_WORD,
      'class \'Type\'',
      'METHOD_ABSTRACT_ADDED_IN_IMPLEMENTED_INTERFACE',
      '[Added] abstract method in an implemented interface of class \'Type\'',
    ],
    ['FIELD', 'field \'count\'', 'FIELD_LESS_ACCESSIBLE', '[Changed] field \'count\': less accessible'],
  ])('describes a %s change to %s with code %s', (kindWord, subject, code, description) => {
    expect(describeJavaApiElementChanges('MODIFIED', [code], subject, kindWord)).toEqual([description])
  })

  // Multiple codes retain their input order, including deprecation changes.
  test('describes change codes and deprecation in order', () => {
    expect(describeJavaApiElementChanges(
      'MODIFIED',
      ['METHOD_RETURN_TYPE_CHANGED', 'ANNOTATION_DEPRECATED_ADDED'],
      'method \'getValue()\'',
      'METHOD',
    )).toEqual([
      '[Changed] return type of method \'getValue()\'',
      '[Deprecated] method \'getValue()\'',
    ])
  })

  // Without change codes, new elements get an addition description and unchanged elements get none.
  test.each([
    ['NEW', ['[Added] class \'Type\'']],
    ['UNCHANGED', []],
  ])('uses status %s when there are no change codes', (status, descriptions) => {
    expect(describeJavaApiElementChanges(status, [], 'class \'Type\'', JAPICMP_TYPE_CODE_WORD)).toEqual(descriptions)
  })

  test('omits whitespace-only details for a modified class without change codes', () => {
    expect(describeJavaApiElementChanges('MODIFIED', [], 'class \'Foo\'', 'CLASS', '   ')).toEqual([
      '[Changed] class \'Foo\'',
    ])
  })

  // Details describe modified elements only when change codes are absent.
  test.each([
    ['details only', 'MODIFIED', [], [
      '[Changed] enum \'CharacterPredicates\' (Class file format version: 51.0 (Java 7) -> 52.0 (Java 8))',
    ]],
    ['change codes override details', 'MODIFIED', ['CLASS_NOW_ABSTRACT'], [
      '[Changed] enum \'CharacterPredicates\' is now abstract',
    ]],
    ['new element ignores details', 'NEW', [], ['[Added] enum \'CharacterPredicates\'']],
  ])('selects the description when %s', (_label, status, changeTypes, descriptions) => {
    expect(describeJavaApiElementChanges(
      status,
      changeTypes,
      'enum \'CharacterPredicates\'',
      JAPICMP_TYPE_CODE_WORD,
      '  Class file format version: 51.0 (Java 7) -> 52.0 (Java 8)  ',
    )).toEqual(descriptions)
  })
})

test('labels an annotation declaration as an annotation type', () => {
  const change: LibraryChangeDto = {
    classId: 'example.Audited',
    changeId: 'added-annotation',
    changeType: 'added',
    details: { elementType: 'ANNOTATION' },
  }

  expect(toLibraryChangeDescriptions(change.classId, [change])).toEqual([
    { severity: 'non-breaking', description: '[Added] annotation type \'Audited\'', typeChange: true },
  ])
})

test.each([
  {
    elementType: 'METHOD',
    member: 'void apply(java.util.List<java.lang.String>)',
    description: '[Added] method \'apply(List<String>)\'',
  },
  {
    elementType: 'METHOD',
    member: 'void put(java.util.Map<java.lang.String, java.lang.Integer>, boolean)',
    description: '[Added] method \'put(Map<String, Integer>, boolean)\'',
  },
  {
    elementType: 'CONSTRUCTOR',
    member: 'example.Outer$Order(java.util.Map<java.lang.String,java.util.List<example.Outer$Inner[]>>, example.$Generated$Member...)',
    description: '[Added] constructor \'Outer.Order(Map<String,List<Outer.Inner[]>>, $Generated.Member...)\'',
  },
])('formats a generic $elementType signature: $member', ({ elementType, member, description }) => {
  const change: LibraryChangeDto = {
    classId: 'example.Outer$Order',
    changeId: 'added-member',
    changeType: 'added',
    details: { elementType: elementType, member: member },
  }

  expect(toLibraryChangeDescriptions(change.classId, [change])).toEqual([
    { severity: 'non-breaking', description: description },
  ])
})

test('describes member changes without details.member using methodId or field name instead of typeChange', () => {
  const methodChange: LibraryChangeDto = {
    classId: 'example.Order',
    changeId: 'method-no-member',
    changeType: 'changed',
    methodId: 'save(java.lang.String)',
    details: { elementType: 'METHOD' },
  }
  const constructorChange: LibraryChangeDto = {
    classId: 'example.Order',
    changeId: 'constructor-no-member',
    changeType: 'removed',
    methodId: 'Order(java.lang.String)',
    details: { elementType: 'CONSTRUCTOR', changeTypes: ['CONSTRUCTOR_REMOVED'] },
  }
  const fieldChange: LibraryChangeDto = {
    classId: 'example.Order',
    changeId: 'field-no-member',
    changeType: 'changed',
    details: { elementType: 'FIELD', name: 'total', changeTypes: ['FIELD_TYPE_CHANGED'] },
  }

  expect(toLibraryChangeDescriptions('example.Order', [methodChange, constructorChange, fieldChange])).toEqual([
    { severity: 'non-breaking', description: '[Changed] method \'save(String)\'', typeChange: undefined },
    { severity: 'non-breaking', description: '[Removed] constructor \'Order(String)\'', typeChange: undefined },
    { severity: 'non-breaking', description: '[Changed] type of field \'total\'', typeChange: undefined },
  ])
})

test('formats only distinct reportable changes for the requested type', () => {
  const className = 'example.Outer$Order'
  const inherited: LibraryChangeDto = {
    classId: className,
    changeId: 'inherited',
    changeType: 'changed',
    details: { elementType: 'CLASS', status: 'MODIFIED' },
  }
  const removed: LibraryChangeDto = {
    ...inherited,
    changeId: 'removed',
    kind: 'INTERFACE',
    changeType: 'removed',
    details: { elementType: 'CLASS', breaking: true },
  }
  const constructor: LibraryChangeDto = {
    ...inherited,
    changeId: 'constructor',
    changeType: 'added',
    details: { elementType: 'CONSTRUCTOR', member: 'Order(java.lang.String, java.lang.Long, java.lang.Boolean)' },
  }
  const unchanged: LibraryChangeDto = {
    ...inherited,
    changeId: 'unchanged',
    details: { elementType: 'FIELD', member: 'int hidden', status: 'UNCHANGED' },
  }
  const deprecated: LibraryChangeDto = {
    ...inherited,
    changeId: 'deprecated',
    changeType: 'deprecated',
    details: { elementType: 'METHOD', member: 'void getValue()' },
  }

  expect(toLibraryChangeDescriptions(className, [
    inherited,
    removed,
    constructor,
    constructor,
    unchanged,
    deprecated,
    { ...removed, changeId: 'other', classId: 'example.Other' },
  ])).toEqual([
    { severity: 'breaking', description: '[Removed] interface \'Outer.Order\'', typeChange: true },
    { severity: 'non-breaking', description: '[Added] constructor \'Order(String, Long, Boolean)\'' },
    { severity: 'annotation', description: '[Deprecated] method \'getValue()\'' },
  ])
})
