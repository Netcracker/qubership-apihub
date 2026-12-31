import { JavaApiTreeBuilder } from '../../src/building-service/javaapi/tree/builder'
import { JavaTypeReferences } from '../../src/shared/javaapi/type-references'
import { javaApiDocument, javaApiElement } from '../helpers/javaapi-fixtures'

describe('Java API type references', () => {
  it('does not record typeKind from rows that carry a member signature', () => {
    const source = javaApiDocument(
      javaApiElement('example.BadMember', { elementType: 'CLASS', member: 'void run()' }),
    )

    expect(JavaTypeReferences.collectJavaApiTypeReferences(source).get('example.BadMember')).toEqual({
      qualifiedName: 'example.BadMember',
      className: 'example.BadMember',
    })
  })

  it('ignores empty and whitespace-only class names when collecting class names', () => {
    const source = javaApiDocument(
      javaApiElement(''),
      javaApiElement(' \t '),
      javaApiElement('example.Valid'),
    )

    expect(JavaTypeReferences.collectJavaApiClassNames(source)).toEqual(new Set(['example.Valid']))
  })

  it('collects class names and references only for rows with a string element type and a recognized status', () => {
    const source = javaApiDocument(
      { className: 'example.MissingType', status: 'UNCHANGED' },
      { className: 'example.NumericType', elementType: 42, status: 'UNCHANGED' },
      { className: 'example.MissingStatus', elementType: 'CLASS' },
      javaApiElement('example.UnknownStatus', { status: 'UNKNOWN' }),
      javaApiElement('example.Valid'),
    )

    expect(JavaTypeReferences.collectJavaApiClassNames(source)).toEqual(new Set(['example.Valid']))
    expect([...JavaTypeReferences.collectJavaApiTypeReferences(source)]).toEqual([
      ['example.Valid', { qualifiedName: 'example.Valid', className: 'example.Valid', typeKind: 'CLASS' }],
    ])
  })

  // Invalid documents and malformed collections yield an empty type registry.
  it.each([
    ['a missing document', undefined],
    ['null', null],
    ['a boolean', false],
    ['a number', 42],
    ['a string', 'invalid'],
    ['an empty object', {}],
    ['malformed collections', { artifacts: {}, typeRefs: {} }],
  ])(
    'returns an empty registry for %s', (_label, source) => {
      expect(JavaTypeReferences.collectJavaApiTypeReferences(source)).toEqual(new Map())
    },
  )

  // Valid rows from every artifact contribute references; malformed artifacts and rows are ignored.
  it('collects real type and member-only rows across artifacts and ignores malformed rows', () => {
    const source = {
      artifacts: [null, {}, { changes: {} }, {
        changes: [null, {}, { className: 42 }, { className: ' \t' },
          javaApiElement('example.Type', { elementType: 'INTERFACE' }),
          javaApiElement('example.Type', { elementType: 'METHOD' }),
          javaApiElement('example.Members', { elementType: 'FIELD' })],
      }, { changes: [javaApiElement('example.Other', { elementType: 'ENUM' })] }],
    }

    expect([...JavaTypeReferences.collectJavaApiTypeReferences(source)]).toEqual([
      ['example.Type', { qualifiedName: 'example.Type', className: 'example.Type', typeKind: 'INTERFACE' }],
      ['example.Members', { qualifiedName: 'example.Members', className: 'example.Members' }],
      ['example.Other', { qualifiedName: 'example.Other', className: 'example.Other', typeKind: 'ENUM' }],
    ])
  })

  // Each supported local type kind indexes the same reference under binary and canonical names.
  it.each(['CLASS', 'INTERFACE', 'ENUM', 'ANNOTATION', 'RECORD'])(
    'indexes a local %s reference by both binary and canonical names', typeKind => {
      const reference = { qualifiedName: 'example.Outer.Inner', className: 'example.Outer$Inner', typeKind }

      expect([...JavaTypeReferences.collectJavaApiTypeReferences({ typeRefs: [reference] })]).toEqual([
        [reference.className, reference],
        [reference.qualifiedName, reference],
      ])
    },
  )

  // Invalid optional metadata is discarded without removing an otherwise valid reference.
  it('keeps local and external references without inventing optional metadata', () => {
    expect([...JavaTypeReferences.collectJavaApiTypeReferences({ typeRefs: [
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

  // Real type rows override reference kinds; member-only rows can acquire a kind from references.
  it('preserves kinds from type rows and fills missing kinds for member-only rows', () => {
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

    expect([...JavaTypeReferences.collectJavaApiTypeReferences(source).values()]).toEqual([
      { qualifiedName: 'example.Type', className: 'example.Type', typeKind: 'ENUM' },
      { qualifiedName: 'example.Members', className: 'example.Members', typeKind: 'INTERFACE' },
    ])
  })

  // Later references with less metadata preserve the existing local name and kind.
  it('preserves the known kind and local class name when later references omit metadata', () => {
    const source = { typeRefs: [
      { qualifiedName: 'example.Local', className: 'example.Local', typeKind: 'ANNOTATION' },
      { qualifiedName: 'example.Local', className: 'example.Local' },
      { qualifiedName: 'example.Local', typeKind: 'CLASS' },
    ] }

    expect([...JavaTypeReferences.collectJavaApiTypeReferences(source).values()]).toEqual([
      { qualifiedName: 'example.Local', className: 'example.Local', typeKind: 'ANNOTATION' },
    ])
  })

  // Later local metadata enriches an external reference; nested aliases use the real type row kind.
  it('upgrades an external entry with local metadata and retains real row metadata under aliases', () => {
    const source = {
      ...javaApiDocument(javaApiElement('example.Outer$Inner', { elementType: 'ENUM' })),
      typeRefs: [
        { qualifiedName: 'example.Local' },
        { qualifiedName: 'example.Local', className: 'example.Local', typeKind: 'INTERFACE' },
        { qualifiedName: 'example.Outer.Inner', className: 'example.Outer$Inner' },
      ],
    }
    const references = JavaTypeReferences.collectJavaApiTypeReferences(source)

    expect(references.get('example.Local')).toEqual({
      qualifiedName: 'example.Local', className: 'example.Local', typeKind: 'INTERFACE',
    })
    expect(references.get('example.Outer.Inner')).toEqual({
      qualifiedName: 'example.Outer.Inner', className: 'example.Outer$Inner', typeKind: 'ENUM',
    })
  })

  // Linking a canonical reference to a binary name applies the real row kind to both aliases.
  it('uses the type row kind when linking a canonical reference to its binary name', () => {
    const references = JavaTypeReferences.collectJavaApiTypeReferences({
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

  // Updating either alias updates the shared entry while preserving its canonical qualified name.
  it.each(['a.Outer.Inner', 'a.Outer$Inner'])(
    'upgrades both aliases and retains the canonical name when a later reference uses %s', qualifiedName => {
      const references = JavaTypeReferences.collectJavaApiTypeReferences({ typeRefs: [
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

  // Type references support links but create neither class-list entries nor nested tree nodes.
  it('keeps reference-only classes out of real class names and nested tree sections', () => {
    const source = {
      ...javaApiDocument(javaApiElement('example.Outer')),
      typeRefs: [{ qualifiedName: 'example.Outer$Helper', className: 'example.Outer$Helper', typeKind: 'CLASS' }],
    }

    expect(JavaTypeReferences.collectJavaApiClassNames(source)).toEqual(new Set(['example.Outer']))
    const root = new JavaApiTreeBuilder({ source, classKey: { className: 'example.Outer' } }).build().root
    expect(root).not.toBeNull()
    expect(root?.childrenNodes().map(node => node.value().section)).not.toContain('nested-classes')
  })
})
