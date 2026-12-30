import {
  JsonSchemaSpecVersion,
  NormalizationRules,
  SPEC_TYPE_JSON_SCHEMA_04,
  SPEC_TYPE_JSON_SCHEMA_06,
  SPEC_TYPE_JSON_SCHEMA_07,
} from '../src'
import { jsonSchemaRules } from '../src/rules/jsonschema'

describe('jsonSchemaRules', () => {
  const versions: JsonSchemaSpecVersion[] = [
    SPEC_TYPE_JSON_SCHEMA_04,
    SPEC_TYPE_JSON_SCHEMA_06,
    SPEC_TYPE_JSON_SCHEMA_07,
  ]

  it('reuses a singleton rule tree per standalone JSON Schema version', () => {
    const byVersion = new Map<JsonSchemaSpecVersion, NormalizationRules>()

    for (const version of versions) {
      const first = jsonSchemaRules(version)
      const second = jsonSchemaRules(version)

      expect(first).toBe(second)
      byVersion.set(version, first)

      const anyOfChild = (first['/anyOf'] as NormalizationRules)['/*'] as () => NormalizationRules
      const allOfChild = (first['/allOf'] as NormalizationRules)['/*'] as () => NormalizationRules
      const defsChild = (first['/definitions'] as NormalizationRules)['/*'] as () => NormalizationRules

      expect(anyOfChild()).toBe(first)
      expect(allOfChild()).toBe(first)
      expect(defsChild()).toBe(first)

      if (version !== SPEC_TYPE_JSON_SCHEMA_04) {
        const containsChild = first['/contains'] as () => NormalizationRules
        expect(containsChild()).toBe(first)
      }
    }

    expect(byVersion.get(SPEC_TYPE_JSON_SCHEMA_04)).not.toBe(byVersion.get(SPEC_TYPE_JSON_SCHEMA_06))
    expect(byVersion.get(SPEC_TYPE_JSON_SCHEMA_06)).not.toBe(byVersion.get(SPEC_TYPE_JSON_SCHEMA_07))
    expect(byVersion.get(SPEC_TYPE_JSON_SCHEMA_04)).not.toBe(byVersion.get(SPEC_TYPE_JSON_SCHEMA_07))
  })

  it('keeps explicit self callbacks isolated from the standalone cache', () => {
    const standalone = jsonSchemaRules(SPEC_TYPE_JSON_SCHEMA_07)
    const customWrapper: NormalizationRules = {}
    const withCustomSelf = jsonSchemaRules(SPEC_TYPE_JSON_SCHEMA_07, () => customWrapper)

    expect(withCustomSelf).not.toBe(standalone)

    const customAnyOfChild = (withCustomSelf['/anyOf'] as NormalizationRules)['/*'] as () => NormalizationRules
    const standaloneAnyOfChild = (standalone['/anyOf'] as NormalizationRules)['/*'] as () => NormalizationRules

    expect(customAnyOfChild()).toBe(customWrapper)
    expect(standaloneAnyOfChild()).toBe(standalone)
    expect(jsonSchemaRules(SPEC_TYPE_JSON_SCHEMA_07)).toBe(standalone)
  })

  it('memoizes repeated child rule thunks without leaking across custom self callbacks', () => {
    const standalone = jsonSchemaRules(SPEC_TYPE_JSON_SCHEMA_07)
    const propertyChild = (standalone['/properties'] as NormalizationRules)['/*'] as () => NormalizationRules
    const oneOfChild = (standalone['/oneOf'] as NormalizationRules)['/*'] as () => NormalizationRules
    const typeChild = standalone['/type'] as (ctx: { value: unknown }) => NormalizationRules

    expect(propertyChild()).toBe(propertyChild())
    expect(oneOfChild()).toBe(oneOfChild())
    expect(typeChild({ value: 'string' })).toBe(typeChild({ value: 'number' }))
    expect(typeChild({ value: ['string'] })).toBe(typeChild({ value: ['number'] }))
    expect(typeChild({ value: 'string' })).not.toBe(typeChild({ value: ['string'] }))

    const customWrapper: NormalizationRules = {}
    const customRules = jsonSchemaRules(SPEC_TYPE_JSON_SCHEMA_07, () => customWrapper)
    const customPropertyChild = (customRules['/properties'] as NormalizationRules)['/*'] as () => NormalizationRules
    expect(customPropertyChild()).toBe(customPropertyChild())
    expect(customPropertyChild()).not.toBe(propertyChild())
  })
})
