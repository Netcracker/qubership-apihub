import { describeJavaApiElementChanges, JAPICMP_TYPE_CODE_WORD } from '../../src/shared/javaapi/change-descriptions'
import { JdiffStatuses } from '../../src/shared/javaapi/types/jdiff-status'

describe('Java API change descriptions', () => {
  // japicmp 0.26.1 codes produce descriptions for the supplied element kind and subject.
  it.each([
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
  it('describes change codes and deprecation in order', () => {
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
  it.each([
    ['NEW', ['[Added] class \'Type\'']],
    ['UNCHANGED', []],
  ])('uses status %s when there are no change codes', (status, descriptions) => {
    expect(describeJavaApiElementChanges(status, [], 'class \'Type\'', JAPICMP_TYPE_CODE_WORD)).toEqual(descriptions)
  })

  // Details describe modified elements only when change codes are absent.
  it.each([
    ['details only', JdiffStatuses.MODIFIED, [], [
      '[Changed] enum \'CharacterPredicates\' (Class file format version: 51.0 (Java 7) -> 52.0 (Java 8))',
    ]],
    ['change codes override details', JdiffStatuses.MODIFIED, ['CLASS_NOW_ABSTRACT'], ['[Changed] enum \'CharacterPredicates\' is now abstract']],
    ['new element ignores details', JdiffStatuses.NEW, [], ['[Added] enum \'CharacterPredicates\'']],
  ])('selects the description when %s', (_label, status, changeTypes, descriptions) => {
    expect(describeJavaApiElementChanges(
      status,
      changeTypes,
      'enum \'CharacterPredicates\'',
      JAPICMP_TYPE_CODE_WORD,
      'Class file format version: 51.0 (Java 7) -> 52.0 (Java 8)',
    )).toEqual(descriptions)
  })
})
