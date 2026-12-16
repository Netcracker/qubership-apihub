import type { JavaApiCompatibility } from '@netcracker/qubership-apihub-next-data-model/model/javaapi/tree/node-value'
import { hasChangeInfoContent } from '../src/utils/javaapi/has-change-info-content'

describe('hasChangeInfoContent', () => {
  const empty: JavaApiCompatibility = { status: 'MODIFIED', breaking: false, changeTypes: [] }

  it('hides absent, unchanged, and severity-only compatibility', () => {
    expect(hasChangeInfoContent(undefined)).toBe(false)
    expect(hasChangeInfoContent({ ...empty, details: 'Details without severity' })).toBe(false)
    expect(hasChangeInfoContent({ ...empty, severity: 'breaking' })).toBe(false)
  })

  it.each<Partial<JavaApiCompatibility>>([
    { details: 'Changed superclass' },
    { changeTypes: ['CLASS_NOW_ABSTRACT'] },
    { binaryCompatible: true },
    { binaryCompatible: false },
    { sourceCompatible: true },
    { sourceCompatible: false },
    { semver: 'MAJOR' },
  ])('shows changed compatibility with content %j', content => {
    expect(hasChangeInfoContent({ ...empty, severity: 'breaking', ...content })).toBe(true)
  })
})
