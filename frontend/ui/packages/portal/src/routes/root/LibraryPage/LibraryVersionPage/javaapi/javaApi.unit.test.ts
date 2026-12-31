import type { ChangeSeverity } from '@netcracker/qubership-apihub-ui-shared/entities/change-severities'

import {
  filterJavaClasses,
  formatMemberCounts,
  getJavaReferenceLink,
  getJavaClassPageLink,
  getPreviousLibraryVersion,
  isJavaReferenceTargetHidden,
  parseJavaSeverityFilters,
  parseJavaTypeFilter,
  toLibraryClassKinds,
} from './javaApi'
import type { LibraryClassListItem } from './libraryClassListItem'

const CLASSES: LibraryClassListItem[] = (['CLASS', 'INTERFACE'] as const).map(typeKind => ({
  className: `example.${typeKind}`,
  displayName: typeKind,
  packageName: 'example',
  typeKind: typeKind,
  memberCount: 0,
  memberKindCounts: { FIELD: 0, CONSTRUCTOR: 0, METHOD: 0 },
  changeCounts: { breaking: 0, 'non-breaking': 0, annotation: 0 },
}))

test('keeps only Java change severities from the URL', () => {
  const raw = 'breaking,deprecated,risky,non-breaking,unclassified,breakng,annotation'.split(',') as ChangeSeverity[]
  expect(parseJavaSeverityFilters(raw)).toEqual(['breaking', 'non-breaking', 'annotation'])
})

describe('Java type filters', () => {
  // Only the supported uppercase Java type kinds pass through unchanged.
  test.each(['CLASS', 'INTERFACE', 'ENUM', 'ANNOTATION', 'RECORD'])('accepts the Java type kind %s', raw => {
    expect(parseJavaTypeFilter(raw)).toBe(raw)
  })

  // Missing, empty, unknown, and lowercase type filters remain unset.
  test.each([
    ['a missing type', null],
    ['an unknown type', 'UNKNOWN'],
    ['an empty type', ''],
    ['a lowercase type', 'annotation'],
  ] as const)('returns undefined for %s', (_case, raw) => {
    expect(parseJavaTypeFilter(raw)).toBeUndefined()
  })
})

describe('library class kind filters', () => {
  // Each viewer type maps to its service kind; an unset filter remains unset.
  test.each(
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

describe('Java class filtering', () => {
  // Records and ordinary classes remain separate when applying a type filter.
  test.each(['RECORD', 'CLASS'] as const)('keeps only %s types when filtering classes and records', javaType => {
    const record: LibraryClassListItem = { ...CLASSES[0], className: 'example.UserId', typeKind: 'RECORD' }
    expect(filterJavaClasses([...CLASSES, record], '', javaType)).toEqual(
      javaType === 'RECORD' ? [record] : [CLASSES[0]],
    )
  })

  test('keeps only annotation types when filtering by ANNOTATION', () => {
    const annotation: LibraryClassListItem = { ...CLASSES[0], className: 'example.Audited', typeKind: 'ANNOTATION' }
    const enumClass: LibraryClassListItem = { ...CLASSES[0], typeKind: 'ENUM' }
    expect(filterJavaClasses([...CLASSES, enumClass, annotation], '', 'ANNOTATION')).toEqual([annotation])
  })

  // Inner classes match both binary names with a dollar sign and display names with a dot.
  test.each(['Outer$In', 'Outer.In'])('finds an inner class with search %s', search => {
    const innerClass: LibraryClassListItem = { ...CLASSES[0], className: 'org.example.Outer$Inner' }
    expect(filterJavaClasses([innerClass], search, undefined)).toEqual([innerClass])
  })
})

describe('Java reference selection', () => {
  // Either a text mismatch or a type mismatch marks a linked class as hidden.
  test.each(
    [
      ['the text filter', 'CLASS', undefined],
      ['the type filter', '', 'CLASS'],
      ['both filters', 'CLASS', 'CLASS'],
    ] as const,
  )('marks a linked type as hidden when it fails %s', (_case, search, javaType) => {
    expect(isJavaReferenceTargetHidden(CLASSES[1], search, javaType)).toBe(true)
  })

  // Visible and unavailable targets leave the current filters intact.
  test.each([
    ['visible', CLASSES[1]],
    ['unavailable', undefined],
  ] as const)(
    'preserves filters when the target is %s',
    (_case, target) => {
      expect(isJavaReferenceTargetHidden(target, 'interface', 'INTERFACE')).toBe(false)
    },
  )

  // Reference links retain a compatible type filter and clear a filter that hides the target.
  test.each(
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

  test('carries the comparison pair from the current query into a reference link', () => {
    const query = new URLSearchParams('previousLibraryId=other%2Flibrary&previousVersion=1.0&document=diff&search=Order')
    const link = getJavaReferenceLink('w.LIB', '2.0', 'a.B$C', 'CLASS', 'CLASS', getPreviousLibraryVersion(query))
    expect(Object.fromEntries(new URLSearchParams(link.search))).toEqual({
      javaClass: 'a.B$C',
      javaType: 'CLASS',
      previousLibraryId: 'other/library',
      previousVersion: '1.0',
    })
  })
})

describe('member count formatting', () => {
  // Member counts use singular or plural nouns, omit zero counts, and show a dash when all counts are zero.
  test.each([
    ['plural member counts', { FIELD: 2, CONSTRUCTOR: 2, METHOD: 2 }, ', ', '2 fields, 2 constructors, 2 methods'],
    ['singular member counts', { FIELD: 1, CONSTRUCTOR: 1, METHOD: 1 }, ' · ', '1 field · 1 constructor · 1 method'],
    ['only methods', { FIELD: 0, CONSTRUCTOR: 0, METHOD: 2 }, ', ', '2 methods'],
    ['zero members', { FIELD: 0, CONSTRUCTOR: 0, METHOD: 0 }, ' · ', '—'],
  ])('formats %s with the expected separator and text', (_case, counts, separator, expected) => {
    expect(formatMemberCounts(counts, separator)).toBe(expected)
  })
})

test('encodes library, version, and class route segments', () => {
  expect(getJavaClassPageLink('w/lib', '1/next', 'org.example.$Type', 'diff').pathname)
    .toBe('/portal/libraries/w%2Flib/versions/1%2Fnext/classes/org.example.%24Type')
})
