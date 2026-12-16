import { JavaApiTreeBuilder } from '../../src/building-service/javaapi/tree/builder'
import { createBuildingServiceLogger } from '../../src/loggers'
import { JavaApiRowDiffs } from '../../src/model/javaapi/tree/property-row-diffs'
import { javaApiDocument, javaApiElement, loadJavaApiSample } from '../helpers/javaapi-fixtures'

// members follow Javadoc section order, with enum constants separate from ordinary fields
describe('JavaApiTreeBuilder', () => {
  it('ignores non-string members and normalizes compatibility before building nodes', () => {
    const className = 'example.Type'
    const root = new JavaApiTreeBuilder({
      classKey: { className },
      source: javaApiDocument(
        javaApiElement(className),
        { ...javaApiElement(className, { elementType: 'METHOD' }), member: 42 },
        {
          ...javaApiElement(className, { elementType: 'METHOD', member: 'void clear', status: 'MODIFIED' }),
          changeTypes: [false, 'ANNOTATION_ADDED', null],
          severity: 42,
        },
      ),
    }).build().root

    const methods = root?.childrenNodes().find(section => section.key === 'methods')
    expect(methods?.childrenNodes().map(node => node.value())).toMatchObject([{
      name: 'clear',
      type: 'void',
      parameterTypes: [],
      compatibility: { changeTypes: ['ANNOTATION_ADDED'], severity: 'annotation' },
    }])
  })

  it('preserves a record root with interfaces and ordinary member sections', () => {
    const className = 'example.UserId'
    const root = new JavaApiTreeBuilder({
      classKey: { className },
      source: javaApiDocument(
        javaApiElement(className, { elementType: 'RECORD', interfaces: ['java.io.Serializable'] }),
        javaApiElement(className, { elementType: 'FIELD', member: 'java.lang.String value' }),
        javaApiElement(className, { elementType: 'CONSTRUCTOR', member: 'UserId(java.lang.String)' }),
        javaApiElement(className, { elementType: 'METHOD', member: 'java.lang.String value()' }),
      ),
    }).build().root

    expect(root?.value()).toMatchObject({ typeKind: 'RECORD', interfaces: ['java.io.Serializable'] })
    const sections = root?.childrenNodes() ?? []
    expect(sections.map(section => section.value().section)).toEqual(['fields', 'constructors', 'methods'])
    expect(sections.map(section => section.childrenNodes().map(member => member.value()))).toMatchObject([
      [{ memberKind: 'FIELD', name: 'value', type: 'java.lang.String' }],
      [{ memberKind: 'CONSTRUCTOR', name: 'UserId', parameterTypes: ['java.lang.String'] }],
      [{ memberKind: 'METHOD', name: 'value', type: 'java.lang.String', parameterTypes: [] }],
    ])
  })

  it('preserves the type kind of a nested record member', () => {
    const className = 'example.Outer'
    const root = new JavaApiTreeBuilder({
      classKey: { className },
      source: javaApiDocument(
        javaApiElement(className),
        javaApiElement(`${className}$UserId`, { elementType: 'RECORD' }),
      ),
    }).build().root

    const sections = root?.childrenNodes() ?? []
    expect(sections.map(section => section.value().section)).toEqual(['nested-classes'])
    expect(sections[0]?.childrenNodes().map(member => member.value())).toMatchObject([
      { memberKind: 'NESTED_CLASS', className: 'example.Outer$UserId', typeKind: 'RECORD' },
    ])
  })

  it('groups members in Javadoc order with nested class kinds and separate enum constants', () => {
    const className = 'example.Mode'
    const root = new JavaApiTreeBuilder({
      classKey: { className },
      source: javaApiDocument(
        javaApiElement(className, { elementType: 'ENUM', modifiers: ['public', 'final'], deprecated: true }),
        javaApiElement(className, {
          elementType: 'METHOD',
          member: 'example.Mode$Entry[] entries(java.lang.String[], int)',
        }),
        javaApiElement(className, {
          elementType: 'FIELD',
          member: 'int count',
          modifiers: ['protected', 'transient', 'volatile'],
          deprecated: true,
        }),
        javaApiElement(className, {
          elementType: 'CONSTRUCTOR',
          member: 'Mode(java.lang.String, int[])',
          modifiers: ['public'],
          deprecated: true,
        }),
        javaApiElement(className, {
          elementType: 'METHOD',
          member: 'void clear()',
          modifiers: ['default', 'synchronized'],
          deprecated: true,
        }),
        javaApiElement(className, {
          elementType: 'FIELD',
          member: 'example.Mode ACTIVE',
          modifiers: ['public', 'static', 'final'],
          deprecated: true,
        }),
        javaApiElement(`${className}$Entry`, {
          elementType: 'INTERFACE',
          modifiers: ['public', 'abstract'],
          deprecated: true,
        }),
      ),
    }).build().root

    expect(root?.value()).toMatchObject({
      className,
      displayName: 'Mode',
      packageName: 'example',
      typeKind: 'ENUM',
      modifiers: ['public', 'final'],
      deprecated: true,
    })
    const sections = root?.childrenNodes() ?? []
    expect(sections.map(node => node.value())).toEqual([
      { section: 'nested-classes', title: 'Nested classes' },
      { section: 'enum-constants', title: 'Enum constants' },
      { section: 'fields', title: 'Fields' },
      { section: 'constructors', title: 'Constructors' },
      { section: 'methods', title: 'Methods' },
    ])
    expect(sections.map(section => section.childrenNodes().map(member => member.value()))).toMatchObject([
      [{
        memberKind: 'NESTED_CLASS',
        name: 'Mode.Entry',
        className: 'example.Mode$Entry',
        typeKind: 'INTERFACE',
        modifiers: ['public', 'abstract'],
        deprecated: true,
      }],
      [{
        memberKind: 'ENUM_CONSTANT',
        name: 'ACTIVE',
        type: undefined,
        modifiers: ['public', 'static', 'final'],
        deprecated: true,
      }],
      [{
        memberKind: 'FIELD',
        name: 'count',
        type: 'int',
        modifiers: ['protected', 'transient', 'volatile'],
        deprecated: true,
      }],
      [{
        memberKind: 'CONSTRUCTOR',
        name: 'Mode',
        type: undefined,
        parameterTypes: ['java.lang.String', 'int[]'],
        modifiers: ['public'],
        deprecated: true,
      }],
      [
        {
          memberKind: 'METHOD',
          name: 'clear',
          type: 'void',
          parameterTypes: [],
          modifiers: ['default', 'synchronized'],
          deprecated: true,
        },
        {
          memberKind: 'METHOD',
          name: 'entries',
          type: 'example.Mode$Entry[]',
          parameterTypes: ['java.lang.String[]', 'int'],
          modifiers: [],
          deprecated: false,
        },
      ],
    ])
    if (!root) {
      throw new Error('Expected a Java class node')
    }
    for (const node of [root, ...sections.flatMap(section => section.childrenNodes())]) {
      expect(JavaApiRowDiffs.takeRowDiff(node)).toBeUndefined()
      expect(node.value().compatibility?.severity).toBeUndefined()
    }
  })

  it.each([
    [undefined, []],
    [[], []],
    ['public', []],
    [null, []],
    [{ public: true }, []],
    [['static', 'unknown', 'public', 'static', 'PUBLIC', 1, null, {}, 'final'], ['static', 'public', 'final']],
  ])('normalizes class and member modifiers from %j', (modifiers, expected) => {
    const className = 'example.Type'
    const root = new JavaApiTreeBuilder({
      classKey: { className },
      source: javaApiDocument(
        javaApiElement(className, { modifiers }),
        javaApiElement(className, { elementType: 'METHOD', member: 'void clear()', modifiers }),
        javaApiElement(`${className}$Nested`, { modifiers }),
      ),
    }).build().root

    expect(root).not.toBeNull()
    const nodes = [root, ...(root?.childrenNodes().flatMap(section => section.childrenNodes()) ?? [])]
    for (const node of nodes) {
      expect(node?.value()).toMatchObject({ modifiers: expected, deprecated: false })
    }
  })

  it('preserves hierarchy names and deduplicates interfaces in source order', () => {
    const className = 'example.Type'
    const root = new JavaApiTreeBuilder({
      classKey: { className },
      source: javaApiDocument(
        javaApiElement(className, {
          superclass: ' example.Base$Nested ',
          interfaces: ['example.Second', ' example.First ', 'example.Second', ' example.First '],
        }),
        javaApiElement(className, {
          elementType: 'METHOD',
          member: 'void run()',
          superclass: 'example.MemberBase',
          interfaces: ['example.MemberInterface'],
        }),
      ),
    }).build().root

    expect(root?.value()).toMatchObject({
      superclass: ' example.Base$Nested ',
      interfaces: ['example.Second', ' example.First '],
    })
  })

  it.each(['', '   ', 42, null, {}, undefined])('rejects malformed superclass %j', superclass => {
    const className = 'example.Type'
    const root = new JavaApiTreeBuilder({
      classKey: { className },
      source: javaApiDocument(javaApiElement(className, { superclass })),
    }).build().root

    expect(root?.value()).toMatchObject({ superclass: undefined, interfaces: [] })
  })

  it.each([
    [undefined, []],
    [[], []],
    ['example.Contract', []],
    [42, []],
    [null, []],
    [{}, []],
    [['', '   ', 42, null, {}, 'example.Second', 'example.First', 'example.Second'],
      ['example.Second', 'example.First']],
  ])('filters and defaults interfaces from %j', (interfaces, expected) => {
    const className = 'example.Type'
    const root = new JavaApiTreeBuilder({
      classKey: { className },
      source: javaApiDocument(javaApiElement(className, { interfaces })),
    }).build().root

    expect(root?.value()).toMatchObject({ interfaces: expected })
  })

  it('defaults root and nested class metadata without leaking member metadata when type rows are absent', () => {
    const className = 'example.MembersOnly'
    const root = new JavaApiTreeBuilder({
      classKey: { className },
      source: javaApiDocument(
        javaApiElement(className, {
          elementType: 'METHOD',
          member: 'void run()',
          modifiers: ['public', 'static'],
          deprecated: true,
          superclass: 'example.MemberBase',
          interfaces: ['example.MemberInterface'],
        }),
        javaApiElement(`${className}$Nested`, {
          elementType: 'METHOD',
          member: 'void helper()',
          modifiers: ['protected'],
          deprecated: true,
        }),
      ),
    }).build().root

    expect(root?.value()).toMatchObject({
      className, modifiers: [], deprecated: false, superclass: undefined, interfaces: [],
    })
    const sections = root?.childrenNodes() ?? []
    const nestedSection = sections.find(section => section.key === 'nested-classes')
    const methodsSection = sections.find(section => section.key === 'methods')
    expect(nestedSection?.childrenNodes().map(node => node.value())).toMatchObject([
      { memberKind: 'NESTED_CLASS', className: `${className}$Nested`, modifiers: [], deprecated: false },
    ])
    expect(methodsSection?.childrenNodes().map(node => node.value())).toMatchObject([
      { memberKind: 'METHOD', name: 'run', modifiers: ['public', 'static'], deprecated: true },
    ])
  })

  it('lists report nested classes under their enclosing class and identifies a nested root', () => {
    const source = loadJavaApiSample('api-report')
    const className = 'com.example.catalog.model.Order'
    const enclosingRoot = new JavaApiTreeBuilder({ source, classKey: { className } }).build().root
    const nestedSection = enclosingRoot?.childrenNodes().find(section => section.key === 'nested-classes')

    expect(nestedSection?.childrenNodes().map(member => member.value())).toMatchObject([
      { name: 'Order.OrderBuilder', className: `${className}$OrderBuilder` },
    ])

    const nestedRoot = new JavaApiTreeBuilder({
      source,
      classKey: { className: `${className}$OrderBuilder` },
    }).build().root

    expect(nestedRoot?.value()).toMatchObject({
      displayName: 'Order.OrderBuilder',
      packageName: 'com.example.catalog.model',
      enclosingClassName: className,
    })
    expect(nestedRoot).not.toBeNull()
    if (nestedRoot) {
      expect(JavaApiRowDiffs.takeRowDiff(nestedRoot)).toBeUndefined()
    }
  })

  it('keeps a field of the owning class type in the fields section', () => {
    const className = 'example.Registry'
    const root = new JavaApiTreeBuilder({
      classKey: { className },
      source: javaApiDocument(
        javaApiElement(className),
        javaApiElement(className, { elementType: 'FIELD', member: 'example.Registry INSTANCE' }),
      ),
    }).build().root

    const sections = root?.childrenNodes() ?? []
    expect(sections.map(section => section.key)).toEqual(['fields'])
    expect(sections[0].childrenNodes().map(member => member.value())).toMatchObject([
      { memberKind: 'FIELD', name: 'INSTANCE', type: className },
    ])
  })

  it.each([
    [true, 'com.example.Status', 'enum-constants', 'ENUM_CONSTANT', undefined],
    [true, 'java.lang.String', 'enum-constants', 'ENUM_CONSTANT', undefined],
    [false, 'com.example.Status', 'fields', 'FIELD', 'com.example.Status'],
    [undefined, 'com.example.Status', 'enum-constants', 'ENUM_CONSTANT', undefined],
    ['false', 'com.example.Status', 'enum-constants', 'ENUM_CONSTANT', undefined],
    ['true', 'java.lang.String', 'fields', 'FIELD', 'java.lang.String'],
    [1, 'java.lang.String', 'fields', 'FIELD', 'java.lang.String'],
    [null, 'com.example.Status', 'enum-constants', 'ENUM_CONSTANT', undefined],
    [{}, 'java.lang.String', 'fields', 'FIELD', 'java.lang.String'],
  ])('classifies enumConstant %j with field type %s as %s', (enumConstant, type, section, memberKind, expectedType) => {
    const className = 'com.example.Status'
    const field = javaApiElement(className, {
      elementType: 'FIELD',
      member: `${type} DEFAULT`,
      ...(enumConstant === undefined ? {} : { enumConstant }),
    })
    const root = new JavaApiTreeBuilder({
      classKey: { className },
      source: javaApiDocument(javaApiElement(className, { elementType: 'ENUM' }), field),
    }).build().root

    const sections = root?.childrenNodes() ?? []
    expect(sections.map(node => node.key)).toEqual([section])
    expect(sections[0].childrenNodes().map(node => node.value())).toMatchObject([
      { memberKind, name: 'DEFAULT', type: expectedType, signature: field.member },
    ])
  })

  it.each([
    ['explicitName', 'java.lang.String', 'explicitName', 'java.lang.String'],
    ['explicitName', '', 'explicitName', 'int'],
    ['explicitName', '   ', 'explicitName', 'int'],
    ['', 'java.lang.String', 'parsedName', 'java.lang.String'],
    ['   ', 'java.lang.String', 'parsedName', 'java.lang.String'],
    [undefined, undefined, 'parsedName', 'int'],
    [42, false, 'parsedName', 'int'],
    [null, {}, 'parsedName', 'int'],
    [[], [], 'parsedName', 'int'],
  ])('resolves structured field name %j and type %j', (name, type, expectedName, expectedType) => {
    const className = 'com.example.Fields'
    const field = javaApiElement(className, {
      elementType: 'FIELD',
      member: 'int parsedName',
      name,
      type,
      modifiers: ['public', 'static', 'final'],
      deprecated: true,
      status: 'REMOVED',
      breaking: true,
    })
    const root = new JavaApiTreeBuilder({
      classKey: { className },
      source: javaApiDocument(javaApiElement(className), field),
    }).build().root

    const fields = root?.childrenNodes().find(section => section.key === 'fields')
    expect(fields?.childrenNodes().map(node => node.value())).toMatchObject([{
      memberKind: 'FIELD',
      name: expectedName,
      type: expectedType,
      signature: field.member,
      modifiers: ['public', 'static', 'final'],
      deprecated: true,
      compatibility: { status: 'REMOVED', breaking: true, severity: 'breaking' },
    }])
  })

  it('orders overloads with the same name by parameter types', () => {
    const className = 'example.Registry'
    const root = new JavaApiTreeBuilder({
      classKey: { className },
      source: javaApiDocument(
        javaApiElement(className),
        javaApiElement(className, { elementType: 'METHOD', member: 'void put(java.lang.String)' }),
        javaApiElement(className, { elementType: 'METHOD', member: 'void put(int)' }),
      ),
    }).build().root

    const methods = root?.childrenNodes().find(section => section.key === 'methods')
    expect(methods?.childrenNodes().map(member => member.value().signature)).toEqual([
      'void put(int)',
      'void put(java.lang.String)',
    ])
  })

  it('returns no root and warns when the class key is unknown', () => {
    const logger = { ...createBuildingServiceLogger(), warn: jest.fn() }
    const tree = new JavaApiTreeBuilder({
      source: javaApiDocument(javaApiElement('example.Known')),
      classKey: { className: 'example.Unknown' },
      logger,
    }).build()

    expect(tree.root).toBeNull()
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('example.Unknown'))
  })

  it.each(['non-breaking', 'breaking'] as const)(
    'keeps explicit severity %s for a modified summary type row',
    severity => {
      const className = 'example.Type$Nested'
      const node = new JavaApiTreeBuilder({
        classKey: { className },
        source: javaApiDocument({ ...javaApiElement(className, { status: 'MODIFIED' }), severity }),
      }).build().root

      expect(node?.value().compatibility?.severity).toBe(severity)
    },
  )

  it.each(
    [
      ['NEW', [], false, 'add', 'green', 'non-breaking'],
      ['REMOVED', [], true, 'remove', 'red', 'breaking'],
      ['MODIFIED', ['ANNOTATION_DEPRECATED_ADDED'], false, 'replace', 'yellow', 'annotation'],
      ['UNCHANGED', ['ANNOTATION_DEPRECATED_ADDED'], false, 'replace', 'yellow', 'annotation'],
      ['UNCHANGED', ['CLASS_NOW_ABSTRACT'], false, 'replace', 'yellow', 'non-breaking'],
      ['UNCHANGED', [], false, undefined, undefined, undefined],
      // A type modified only through its members has no row diff.
      ['MODIFIED', [], true, undefined, undefined, undefined],
    ] as const,
  )('derives the row diff for %s with codes %s', (status, changeTypes, breaking, action, color, severity) => {
    const className = 'example.Type'
    const node = new JavaApiTreeBuilder({
      classKey: { className },
      source: javaApiDocument(javaApiElement(className, { status, changeTypes: [...changeTypes], breaking })),
    }).build().root

    expect(node).not.toBeNull()
    if (!node) {
      throw new Error('Expected a Java class node')
    }
    const rowDiff = JavaApiRowDiffs.takeRowDiff(node)
    if (!action) {
      expect(rowDiff).toBeUndefined()
      return
    }
    expect(rowDiff).toEqual({
      backgroundColor: color,
      diffType: severity,
    })
  })
})
