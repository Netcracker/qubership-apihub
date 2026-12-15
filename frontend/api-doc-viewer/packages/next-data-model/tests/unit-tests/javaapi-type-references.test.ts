import { JavaApiTreeBuilder } from '../../src/building-service/javaapi/tree/builder'
import { collectJavaApiClassNames } from '../../src/shared/javaapi/class-names'
import { collectJavaApiTypeReferences } from '../../src/shared/javaapi/type-references'
import { javaApiDocument, javaApiElement } from '../helpers/javaapi-fixtures'

describe('collectJavaApiTypeReferences', () => {
  test.each([undefined, null, false, 42, 'invalid', {}, { artifacts: {}, typeRefs: {} }])(
    'returns an empty registry for %j', source => {
      expect(collectJavaApiTypeReferences(source)).toEqual(new Map())
    },
  )

  test('collects real type and member-only rows across artifacts and ignores malformed rows', () => {
    const source = {
      artifacts: [null, {}, { changes: {} }, {
        changes: [null, {}, { className: 42 }, { className: ' \t' },
          javaApiElement('example.Type', { elementType: 'INTERFACE' }),
          javaApiElement('example.Type', { elementType: 'METHOD' }),
          javaApiElement('example.Members', { elementType: 'FIELD' })],
      }, { changes: [javaApiElement('example.Other', { elementType: 'ENUM' })] }],
    }

    expect([...collectJavaApiTypeReferences(source)]).toEqual([
      ['example.Type', { qualifiedName: 'example.Type', className: 'example.Type', typeKind: 'INTERFACE' }],
      ['example.Members', { qualifiedName: 'example.Members', className: 'example.Members' }],
      ['example.Other', { qualifiedName: 'example.Other', className: 'example.Other', typeKind: 'ENUM' }],
    ])
  })

  test.each(['CLASS', 'INTERFACE', 'ENUM', 'ANNOTATION', 'RECORD'])(
    'indexes a local %s reference by both binary and canonical names', typeKind => {
      const reference = { qualifiedName: 'example.Outer.Inner', className: 'example.Outer$Inner', typeKind }

      expect([...collectJavaApiTypeReferences({ typeRefs: [reference] })]).toEqual([
        [reference.className, reference],
        [reference.qualifiedName, reference],
      ])
    },
  )

  test('keeps local and external references without inventing optional metadata', () => {
    expect([...collectJavaApiTypeReferences({ typeRefs: [
      { qualifiedName: 'example.Local', className: 'example.Local' },
      { qualifiedName: 'java.lang.String', typeKind: 'CLASS' },
      { qualifiedName: 'java.lang.Number', className: ' ', typeKind: 'invalid' },
      { qualifiedName: 'example.Invalid', className: 'example.Invalid', typeKind: {} },
      null, false, {}, { qualifiedName: 42 }, { qualifiedName: ' \n' },
    ] })]).toEqual([
      ['example.Local', { qualifiedName: 'example.Local', className: 'example.Local' }],
      ['java.lang.String', { qualifiedName: 'java.lang.String', typeKind: 'CLASS' }],
      ['java.lang.Number', { qualifiedName: 'java.lang.Number' }],
      ['example.Invalid', { qualifiedName: 'example.Invalid', className: 'example.Invalid' }],
    ])
  })

  test('preserves authoritative real type kinds and upgrades member-only rows', () => {
    const source = {
      ...javaApiDocument(
        javaApiElement('example.Type', { elementType: 'ENUM' }),
        javaApiElement('example.Members', { elementType: 'METHOD' }),
      ),
      typeRefs: [
        { qualifiedName: 'example.Type', className: 'example.Type', typeKind: 'CLASS' },
        { qualifiedName: 'example.Members', className: 'example.Members', typeKind: 'INTERFACE' },
      ],
    }

    expect([...collectJavaApiTypeReferences(source).values()]).toEqual([
      { qualifiedName: 'example.Type', className: 'example.Type', typeKind: 'ENUM' },
      { qualifiedName: 'example.Members', className: 'example.Members', typeKind: 'INTERFACE' },
    ])
  })

  test('never downgrades a known kind or local class name with a later reference', () => {
    const source = { typeRefs: [
      { qualifiedName: 'example.Local', className: 'example.Local', typeKind: 'ANNOTATION' },
      { qualifiedName: 'example.Local', className: 'example.Local' },
      { qualifiedName: 'example.Local', typeKind: 'CLASS' },
    ] }

    expect([...collectJavaApiTypeReferences(source).values()]).toEqual([
      { qualifiedName: 'example.Local', className: 'example.Local', typeKind: 'ANNOTATION' },
    ])
  })

  test('upgrades an external entry with local metadata and retains real row metadata under aliases', () => {
    const source = {
      ...javaApiDocument(javaApiElement('example.Outer$Inner', { elementType: 'ENUM' })),
      typeRefs: [
        { qualifiedName: 'example.Local' },
        { qualifiedName: 'example.Local', className: 'example.Local', typeKind: 'INTERFACE' },
        { qualifiedName: 'example.Outer.Inner', className: 'example.Outer$Inner' },
      ],
    }
    const references = collectJavaApiTypeReferences(source)

    expect(references.get('example.Local')).toEqual({
      qualifiedName: 'example.Local', className: 'example.Local', typeKind: 'INTERFACE',
    })
    expect(references.get('example.Outer.Inner')).toEqual({
      qualifiedName: 'example.Outer.Inner', className: 'example.Outer$Inner', typeKind: 'ENUM',
    })
  })

  test('prefers real binary row kinds when linking an earlier canonical-only reference', () => {
    const references = collectJavaApiTypeReferences({
      ...javaApiDocument(javaApiElement('a.Outer$Inner', { elementType: 'ENUM' })),
      typeRefs: [
        { qualifiedName: 'a.Outer.Inner', typeKind: 'INTERFACE' },
        { qualifiedName: 'a.Outer.Inner', className: 'a.Outer$Inner' },
      ],
    })

    expect(references.get('a.Outer$Inner')).toStrictEqual({
      qualifiedName: 'a.Outer.Inner', className: 'a.Outer$Inner', typeKind: 'ENUM',
    })
    expect(references.get('a.Outer.Inner')).toBe(references.get('a.Outer$Inner'))
  })

  test.each(['a.Outer.Inner', 'a.Outer$Inner'])(
    'upgrades both aliases and retains the canonical name when a later reference uses %s', qualifiedName => {
      const references = collectJavaApiTypeReferences({ typeRefs: [
        { qualifiedName: 'a.Outer.Inner', className: 'a.Outer$Inner' },
        {
          qualifiedName,
          ...(qualifiedName === 'a.Outer$Inner' ? { className: 'a.Outer$Inner' } : {}),
          typeKind: 'INTERFACE',
        },
      ] })

      expect(references.get('a.Outer$Inner')).toStrictEqual({
        qualifiedName: 'a.Outer.Inner', className: 'a.Outer$Inner', typeKind: 'INTERFACE',
      })
      expect(references.get('a.Outer.Inner')).toBe(references.get('a.Outer$Inner'))
    },
  )

  test('keeps reference-only classes out of real class names and nested tree sections', () => {
    const source = {
      ...javaApiDocument(javaApiElement('example.Outer')),
      typeRefs: [{ qualifiedName: 'example.Outer$Helper', className: 'example.Outer$Helper', typeKind: 'CLASS' }],
    }

    expect(collectJavaApiClassNames(source)).toEqual(new Set(['example.Outer']))
    const root = new JavaApiTreeBuilder({ source, classKey: { className: 'example.Outer' } }).build().root
    expect(root).not.toBeNull()
    expect(root?.childrenNodes().map(node => node.value().section)).not.toContain('nested-classes')
  })
})
