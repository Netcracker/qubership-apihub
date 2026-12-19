import type { JavaApiCompatibility } from '@netcracker/qubership-apihub-next-data-model/model/javaapi/tree/node-value'
import { hasChangeInfoContent } from '../src/utils/javaapi/has-change-info-content'

// Change info appears only when compatibility has both severity and content.
describe('Java API change info visibility', () => {
  const empty: JavaApiCompatibility = { status: 'MODIFIED', breaking: false, changeTypes: [] }

  // Absent entries, entries without severity, and severity alone stay hidden.
  it('hides compatibility without both severity and content', () => {
    expect(hasChangeInfoContent(undefined)).toBe(false)
    expect(hasChangeInfoContent({ ...empty, details: 'Details without severity' })).toBe(false)
    expect(hasChangeInfoContent({ ...empty, severity: 'breaking' })).toBe(false)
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
    expect(hasChangeInfoContent({ ...empty, severity: 'breaking', ...content })).toBe(true)
  })
})
