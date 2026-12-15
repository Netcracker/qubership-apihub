import type { JavaApiClassListItem } from '@netcracker/qubership-apihub-api-doc-viewer'

import {
  filterJavaClasses,
  formatMemberCounts,
  getJavaReferenceLink,
  isJavaReferenceTargetHidden,
  parseJavaTypeFilter,
  toLibraryClassKinds,
} from './javaApi'

const CLASSES: JavaApiClassListItem[] = (['CLASS', 'INTERFACE'] as const).map(typeKind => ({
  className: `example.${typeKind}`,
  displayName: typeKind,
  packageName: 'example',
  typeKind: typeKind,
  memberCount: 0,
  memberKindCounts: { FIELD: 0, CONSTRUCTOR: 0, METHOD: 0 },
  changeCounts: { breaking: 0, 'non-breaking': 0, annotation: 0 },
  changes: [],
  elements: [],
}))

describe('parseJavaTypeFilter', () => {
  test.each(['CLASS', 'INTERFACE', 'ENUM', 'ANNOTATION', 'RECORD'])('accepts the Java type kind %s', raw => {
    expect(parseJavaTypeFilter(raw)).toBe(raw)
  })

  test.each([null, 'UNKNOWN', '', 'annotation'])('returns undefined for %s', raw => {
    expect(parseJavaTypeFilter(raw)).toBeUndefined()
  })
})

describe('toLibraryClassKinds', () => {
  it.each(
    [
      ['CLASS', ['class']],
      ['INTERFACE', ['interface']],
      ['ENUM', ['enum']],
      ['ANNOTATION', ['annotation']],
      ['RECORD', ['record']],
      [undefined, undefined],
    ] as const,
  )('maps the Java type filter %s to service kinds', (javaType, expected) => {
    expect(toLibraryClassKinds(javaType)).toEqual(expected)
  })
})

describe('filterJavaClasses', () => {
  test.each(['RECORD', 'CLASS'] as const)('keeps only %s types when filtering classes and records', javaType => {
    const record: JavaApiClassListItem = { ...CLASSES[0], className: 'example.UserId', typeKind: 'RECORD' }
    expect(filterJavaClasses([...CLASSES, record], '', javaType)).toEqual(
      javaType === 'RECORD' ? [record] : [CLASSES[0]],
    )
  })

  test('keeps only annotation types when filtering by ANNOTATION', () => {
    const annotation: JavaApiClassListItem = { ...CLASSES[0], className: 'example.Audited', typeKind: 'ANNOTATION' }
    const enumClass: JavaApiClassListItem = { ...CLASSES[0], typeKind: 'ENUM' }
    expect(filterJavaClasses([...CLASSES, enumClass, annotation], '', 'ANNOTATION')).toEqual([annotation])
  })

  it.each(['Outer$In', 'Outer.In'])('finds an inner class with search %s', search => {
    const innerClass: JavaApiClassListItem = { ...CLASSES[0], className: 'org.example.Outer$Inner' }
    expect(filterJavaClasses([innerClass], search, undefined)).toEqual([innerClass])
  })
})

describe('Java Reference selection', () => {
  it.each(
    [
      ['CLASS', undefined],
      ['', 'CLASS'],
      ['CLASS', 'CLASS'],
    ] as const,
  )('reveals a linked type hidden by search %s and kind %s', (search, javaType) => {
    expect(isJavaReferenceTargetHidden(CLASSES[1], search, javaType)).toBe(true)
  })

  it.each([CLASSES[1], undefined])(
    'preserves filters when the target %j is visible or unavailable',
    target => {
      expect(isJavaReferenceTargetHidden(target, 'interface', 'INTERFACE')).toBe(false)
    },
  )

  it.each(
    [
      ['INTERFACE', 'INTERFACE', '?javaClass=a.B%24C&javaType=INTERFACE'],
      ['INTERFACE', 'CLASS', '?javaClass=a.B%24C'],
      ['ANNOTATION', 'ANNOTATION', '?javaClass=a.B%24C&javaType=ANNOTATION'],
      ['ANNOTATION', 'CLASS', '?javaClass=a.B%24C'],
      ['RECORD', 'RECORD', '?javaClass=a.B%24C&javaType=RECORD'],
      ['RECORD', 'CLASS', '?javaClass=a.B%24C'],
      ['CLASS', 'RECORD', '?javaClass=a.B%24C'],
      ['INTERFACE', undefined, '?javaClass=a.B%24C&javaType=INTERFACE'],
      [undefined, 'CLASS', '?javaClass=a.B%24C'],
    ] as const,
  )('links a type with filter %s and target kind %s', (javaType, targetTypeKind, search) => {
    expect(getJavaReferenceLink('w.LIB', '1.0', 'a.B$C', javaType, targetTypeKind).search).toBe(search)
  })
})

describe('formatMemberCounts', () => {
  it.each([
    [{ FIELD: 2, CONSTRUCTOR: 2, METHOD: 2 }, ', ', '2 fields, 2 constructors, 2 methods'],
    [{ FIELD: 1, CONSTRUCTOR: 1, METHOD: 1 }, ' · ', '1 field · 1 constructor · 1 method'],
    [{ FIELD: 0, CONSTRUCTOR: 0, METHOD: 2 }, ', ', '2 methods'],
    [{ FIELD: 0, CONSTRUCTOR: 0, METHOD: 0 }, ' · ', '—'],
  ])('formats %j with separator %s as %s', (counts, separator, expected) => {
    expect(formatMemberCounts(counts, separator)).toBe(expected)
  })
})
