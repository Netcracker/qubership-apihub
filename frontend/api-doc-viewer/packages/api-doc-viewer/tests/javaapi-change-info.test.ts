import type { JavaApiCompatibility } from '@netcracker/qubership-apihub-next-data-model/model/javaapi/tree/node-value'
import { JavaApiRowDiffs } from '@netcracker/qubership-apihub-next-data-model/model/javaapi/tree/property-row-diffs'

// Change info appears only when compatibility has both severity and content.
describe('Java API change info visibility', () => {
  const empty: JavaApiCompatibility = { status: 'MODIFIED', breaking: false, changeTypes: [] }

  // Absent entries, entries without severity, and severity alone stay hidden.
  it('hides compatibility without both severity and content', () => {
    expect(JavaApiRowDiffs.hasChangeInfoContent(undefined)).toBe(false)
    expect(JavaApiRowDiffs.hasChangeInfoContent({ ...empty, details: 'Details without severity' })).toBe(false)
    expect(JavaApiRowDiffs.hasChangeInfoContent({ ...empty, severity: 'breaking' })).toBe(false)
  })

  // Any content field makes the entry visible, including explicit false compatibility flags.
  it.each<[string, Partial<JavaApiCompatibility>]>([
    ['details text', { details: 'Changed superclass' }],
    ['change codes', { changeTypes: ['CLASS_NOW_ABSTRACT'] }],
    ['binary compatibility', { binaryCompatible: true }],
    ['binary incompatibility', { binaryCompatible: false }],
    ['source compatibility', { sourceCompatible: true }],
    ['source incompatibility', { sourceCompatible: false }],
    ['a semantic version change', { semver: 'MAJOR' }],
  ])('shows changed compatibility with %s', (_label, content) => {
    expect(JavaApiRowDiffs.hasChangeInfoContent({ ...empty, severity: 'breaking', ...content })).toBe(true)
  })
})
