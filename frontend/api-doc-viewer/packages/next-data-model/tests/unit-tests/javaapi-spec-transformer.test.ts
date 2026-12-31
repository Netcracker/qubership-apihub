import { JavaApiSpecTransformer, JAVA_API_LOG_PREFIX } from '../../src/building-service/javaapi/shared/javaapi-spec-transformer'
import { createBuildingServiceLogger } from '../../src/loggers'
import { javaApiDocument, javaApiElement } from '../helpers/javaapi-fixtures'

describe('Java API document validation', () => {
  it.each([null, { artifacts: [] }])('warns and returns no class for an empty source %j', source => {
    const warn = jest.fn()
    const transformer = new JavaApiSpecTransformer({ ...createBuildingServiceLogger(), warn })

    expect(transformer.transformSourceToClassOrientedSpec(source, { className: 'example.Type' })).toBeNull()
    expect(warn).toHaveBeenCalledWith(`${JAVA_API_LOG_PREFIX} The source has no jdiff elements`)
  })

  it('ignores blank change types on an unchanged method', () => {
    const className = 'example.Type'
    const source = javaApiDocument(javaApiElement(className, {
      elementType: 'METHOD', member: 'void reset()', status: 'UNCHANGED', changeTypes: ['   ', ''],
    }))
    const transformer = new JavaApiSpecTransformer(createBuildingServiceLogger())

    const spec = transformer.transformSourceToClassOrientedSpec(source, { className })

    expect(spec?.sections.get('methods')?.[0].compatibility).toMatchObject({
      changeTypes: [], severity: undefined,
    })
  })

  it('trims annotation change types before classifying them', () => {
    const className = 'example.Type'
    const source = javaApiDocument(javaApiElement(className, { changeTypes: [' ANNOTATION_ADDED ', ''] }))
    const transformer = new JavaApiSpecTransformer(createBuildingServiceLogger())

    const spec = transformer.transformSourceToClassOrientedSpec(source, { className })

    expect(spec?.classValue.compatibility).toMatchObject({ changeTypes: ['ANNOTATION_ADDED'], severity: 'annotation' })
  })

  it('classifies mixed annotation and method changes as non-breaking when breaking is false', () => {
    const className = 'example.Type'
    const source = javaApiDocument(javaApiElement(className, {
      elementType: 'METHOD', member: 'void reset()', status: 'MODIFIED',
      changeTypes: ['ANNOTATION_ADDED', 'METHOD_NOW_FINAL'], breaking: false,
    }))
    const transformer = new JavaApiSpecTransformer(createBuildingServiceLogger())

    const spec = transformer.transformSourceToClassOrientedSpec(source, { className })

    expect(spec?.sections.get('methods')?.[0].compatibility?.severity).toBe('non-breaking')
  })

  it('trims semver and ignores whitespace-only semver values', () => {
    const source = javaApiDocument(
      javaApiElement('example.A', { status: 'MODIFIED', changeTypes: ['CLASS_NOW_FINAL'], semver: '  MINOR  ' }),
      javaApiElement('example.B', { status: 'MODIFIED', changeTypes: ['CLASS_NOW_FINAL'], semver: '   ' }),
    )
    const transformer = new JavaApiSpecTransformer(createBuildingServiceLogger())

    const specA = transformer.transformSourceToClassOrientedSpec(source, { className: 'example.A' })
    const specB = transformer.transformSourceToClassOrientedSpec(source, { className: 'example.B' })

    expect(specA?.classValue.compatibility.semver).toBe('MINOR')
    expect(specB?.classValue.compatibility.semver).toBeUndefined()
  })

  it('treats a string breaking flag as false', () => {
    const className = 'example.Type'
    const transformer = new JavaApiSpecTransformer(createBuildingServiceLogger())
    const spec = transformer.transformSourceToClassOrientedSpec(javaApiDocument({
      ...javaApiElement(className, { status: 'REMOVED' }),
      breaking: 'false',
    }), { className })

    expect(spec?.classValue.compatibility).toMatchObject({ breaking: false, severity: 'non-breaking' })
  })

  // Invalid optional fields are discarded independently; explicit boolean false remains valid.
  it('discards optional fields with invalid types and preserves false compatibility flags', () => {
    const className = 'example.Type'
    const transformer = new JavaApiSpecTransformer(createBuildingServiceLogger())
    const spec = transformer.transformSourceToClassOrientedSpec(javaApiDocument({
      ...javaApiElement(className, { status: 'REMOVED' }),
      details: { text: 'Removed type' },
      semver: 42,
      binaryCompatible: 'false',
      sourceCompatible: false,
      deprecated: 'true',
    }), { className })

    expect(spec?.classValue.compatibility).toMatchObject({
      details: undefined,
      semver: undefined,
      binaryCompatible: undefined,
      sourceCompatible: false,
    })
    expect(spec?.classValue.deprecated).toBe(false)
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
    const source = javaApiDocument(
      { ...javaApiElement('example.Invalid'), ...invalidFields },
      javaApiElement('example.Valid'),
    )

    expect(transformer.transformSourceToClassOrientedSpec(source, { className: 'example.Valid' })?.classValue.className)
      .toBe('example.Valid')
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(`${JAVA_API_LOG_PREFIX} Dropped invalid jdiff element`))
    expect(transformer.transformSourceToClassOrientedSpec(source, { className: 'example.Invalid' })).toBeNull()
  })
})
