import { JavaApiSpecTransformer, JAVA_API_LOG_PREFIX } from '../../src/building-service/javaapi/shared/javaapi-spec-transformer'
import { createBuildingServiceLogger } from '../../src/loggers'
import { javaApiDocument, javaApiElement } from '../helpers/javaapi-fixtures'

describe('Java API document validation', () => {
  it('treats a string breaking flag as false', () => {
    const transformer = new JavaApiSpecTransformer(createBuildingServiceLogger())
    const [item] = transformer.transformSourceToClassList(javaApiDocument({
      ...javaApiElement('example.Type', { status: 'REMOVED' }),
      breaking: 'false',
    }))

    expect(item.compatibility).toMatchObject({ breaking: false, severity: 'non-breaking' })
    expect(item.changeCounts).toEqual({ breaking: 0, 'non-breaking': 1, annotation: 0 })
  })

  // Invalid optional fields are discarded independently; explicit boolean false remains valid.
  it('discards optional fields with invalid types and preserves false compatibility flags', () => {
    const transformer = new JavaApiSpecTransformer(createBuildingServiceLogger())
    const [item] = transformer.transformSourceToClassList(javaApiDocument({
      ...javaApiElement('example.Type', { status: 'REMOVED' }),
      details: { text: 'Removed type' },
      semver: 42,
      binaryCompatible: 'false',
      sourceCompatible: false,
      deprecated: 'true',
    }))

    expect(item.compatibility).toMatchObject({
      details: undefined,
      semver: undefined,
      binaryCompatible: undefined,
      sourceCompatible: false,
    })
    expect(item.deprecated).toBe(false)
    expect(item.changes).toEqual([{
      severity: 'non-breaking',
      description: "[Removed] class 'Type'",
      typeChange: true,
    }])
  })

  // Each invalid required field drops only its row and emits a warning; valid neighboring rows remain.
  it.each([
    ['an unknown status', { status: 'UNKNOWN' }],
    ['an empty class name', { className: '' }],
    ['a numeric class name', { className: 42 }],
    ['a missing element type', { elementType: undefined }],
  ])('drops a row with %s and logs a warning', (_label, invalidFields) => {
    const warn = jest.fn()
    const transformer = new JavaApiSpecTransformer({ ...createBuildingServiceLogger(), warn })
    const items = transformer.transformSourceToClassList(javaApiDocument(
      { ...javaApiElement('example.Invalid'), ...invalidFields },
      javaApiElement('example.Valid'),
    ))

    expect(items.map(item => item.className)).toEqual(['example.Valid'])
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(`${JAVA_API_LOG_PREFIX} Dropped invalid jdiff element`))
  })
})
