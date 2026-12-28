import { JavaApiTreeBuilder } from '../../src/building-service/javaapi/tree/builder'
import { createBuildingServiceLogger } from '../../src/loggers'
import { JavaApiRowDiffs } from '../../src/model/javaapi/tree/property-row-diffs'
import { javaApiDocument, javaApiElement, loadJavaApiSample } from '../helpers/javaapi-fixtures'

describe('Java API class trees', () => {
  test('orders equal member names by signature', () => {
    const className = 'example.Type'
    const root = new JavaApiTreeBuilder({
      classKey: { className },
      source: javaApiDocument(
        javaApiElement(className),
        javaApiElement(className, { elementType: 'FIELD', member: 'long value' }),
        javaApiElement(className, { elementType: 'FIELD', member: 'int value' }),
      ),
    }).build().root

    const fields = root?.childrenNodes().find(section => section.key === 'fields')
    expect(fields?.childrenNodes().map(node => node.value().signature)).toEqual(['int value', 'long value'])
  })

  // Invalid members are excluded; valid members retain only supported compatibility codes.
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

  // Records retain their kind and interfaces while using the standard field, constructor, and method sections.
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

  // Section order follows Javadoc regardless of input order; enum constants and nested types keep their metadata.
  // An unchanged tree has no row diffs or compatibility severity.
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

  // All node kinds accept only recognized modifiers, deduplicated in source order.
  it.each([
    ['missing modifiers', undefined, []],
    ['an empty list', [], []],
    ['a string', 'public', []],
    ['null', null, []],
    ['an object', { public: true }, []],
    ['mixed valid and invalid modifiers', ['static', 'unknown', ' public ', 'static', 'PUBLIC', 1, null, {}, 'final'], ['static', 'public', 'final']],
  ])('normalizes class and member modifiers from %s', (_label, modifiers, expected) => {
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

  it('trims hierarchy names and deduplicates interfaces in source order', () => {
    const className = 'example.Type'
    const root = new JavaApiTreeBuilder({
      classKey: { className },
      source: javaApiDocument(
        javaApiElement(className, {
          superclass: ' example.Base$Nested ',
          interfaces: ['example.Second', ' example.First ', ' example.Second ', 'example.First'],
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
      superclass: 'example.Base$Nested',
      interfaces: ['example.Second', 'example.First'],
    })
  })

  // Empty, missing, and non-string superclass values yield no superclass.
  it.each([['an empty string', ''], ['a blank string', '   '], ['a number', 42],
    ['null', null], ['an object', {}], ['a missing value', undefined]])('rejects a superclass supplied as %s', (_label, superclass) => {
    const className = 'example.Type'
    const root = new JavaApiTreeBuilder({
      classKey: { className },
      source: javaApiDocument(javaApiElement(className, { superclass })),
    }).build().root

    expect(root?.value()).toMatchObject({ superclass: undefined, interfaces: [] })
  })

  // Non-array interfaces default to an empty list; arrays retain unique nonblank strings in source order.
  it.each([
    ['a missing value', undefined, []],
    ['an empty list', [], []],
    ['a string', 'example.Contract', []],
    ['a number', 42, []],
    ['null', null, []],
    ['an object', {}, []],
    ['mixed valid and invalid entries', ['', '   ', 42, null, {}, 'example.Second', 'example.First', 'example.Second'],
      ['example.Second', 'example.First']],
  ])('filters and defaults interfaces from %s', (_label, interfaces, expected) => {
    const className = 'example.Type'
    const root = new JavaApiTreeBuilder({
      classKey: { className },
      source: javaApiDocument(javaApiElement(className, { interfaces })),
    }).build().root

    expect(root?.value()).toMatchObject({ interfaces: expected })
  })

  // Missing type rows use default class metadata while member nodes retain their own metadata.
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

  // The same nested class appears under its owner and can also be built as a root with its enclosing name.
  it('lists nested classes under their owner and identifies their enclosing class when built as roots', () => {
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

  // Boolean flags override type inference; otherwise, fields of the owning enum type become enum constants.
  it.each([
    ['the flag is true and the type matches', true, 'com.example.Status', 'enum-constants', 'ENUM_CONSTANT', undefined],
    ['the flag is true and the type differs', true, 'java.lang.String', 'enum-constants', 'ENUM_CONSTANT', undefined],
    ['the flag is false and the type matches', false, 'com.example.Status', 'fields', 'FIELD', 'com.example.Status'],
    ['the flag is missing and the type matches', undefined, 'com.example.Status', 'enum-constants', 'ENUM_CONSTANT', undefined],
    ['the flag is a string and the type matches', 'false', 'com.example.Status', 'enum-constants', 'ENUM_CONSTANT', undefined],
    ['the flag is a string and the type differs', 'true', 'java.lang.String', 'fields', 'FIELD', 'java.lang.String'],
    ['the flag is numeric and the type differs', 1, 'java.lang.String', 'fields', 'FIELD', 'java.lang.String'],
    ['the flag is null and the type matches', null, 'com.example.Status', 'enum-constants', 'ENUM_CONSTANT', undefined],
    ['the flag is an object and the type differs', {}, 'java.lang.String', 'fields', 'FIELD', 'java.lang.String'],
  ])('classifies an enum field when %s', (_label, enumConstant, type, section, memberKind, expectedType) => {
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

  // Structured field names and types override the signature independently when each is a nonblank string.
  it.each([
    ['a structured name and type', 'explicitName', 'java.lang.String', 'explicitName', 'java.lang.String'],
    ['padded name and type', ' explicitName ', ' java.lang.String ', 'explicitName', 'java.lang.String'],
    ['an empty structured type', 'explicitName', '', 'explicitName', 'int'],
    ['a blank structured type', 'explicitName', '   ', 'explicitName', 'int'],
    ['an empty structured name', '', 'java.lang.String', 'parsedName', 'java.lang.String'],
    ['a blank structured name', '   ', 'java.lang.String', 'parsedName', 'java.lang.String'],
    ['missing structured values', undefined, undefined, 'parsedName', 'int'],
    ['numeric and boolean values', 42, false, 'parsedName', 'int'],
    ['null and object values', null, {}, 'parsedName', 'int'],
    ['array values', [], [], 'parsedName', 'int'],
  ])('resolves field metadata with %s', (_label, name, type, expectedName, expectedType) => {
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

  it.each([
    ['UNCHANGED', 'non-breaking'],
    ['MODIFIED', 'breaking'],
  ] as const)('hides the severity of a %s root without its own changes', (status, severity) => {
    const className = 'example.Type'
    const root = new JavaApiTreeBuilder({
      classKey: { className },
      source: javaApiDocument({ ...javaApiElement(className, { status }), severity }),
    }).build().root

    expect(root?.value().compatibility).toMatchObject({ status, severity: undefined })
  })

  it.each(['non-breaking', 'breaking'] as const)(
    'keeps explicit severity %s only when a modified summary row renders as a nested entry',
    severity => {
      const className = 'example.Type'
      const nestedClassName = className + '$Nested'
      const source = javaApiDocument(
        javaApiElement(className),
        { ...javaApiElement(nestedClassName, { status: 'MODIFIED' }), severity },
      )
      const root = new JavaApiTreeBuilder({ classKey: { className }, source }).build().root
      const nested = root?.childrenNodes().find(section => section.key === 'nested-classes')?.childrenNodes()[0]
      const nestedRoot = new JavaApiTreeBuilder({ classKey: { className: nestedClassName }, source }).build().root

      expect(nested?.value().compatibility?.severity).toBe(severity)
      expect(nestedRoot?.value().compatibility).toMatchObject({ status: 'MODIFIED', severity: undefined })
    },
  )

  it('uses explicit severity on a reportable removed type', () => {
    const className = 'example.Type'
    const root = new JavaApiTreeBuilder({
      classKey: { className },
      source: javaApiDocument({
        ...javaApiElement(className, { status: 'REMOVED', breaking: false }),
        severity: 'breaking',
      }),
    }).build().root

    expect(root?.value().compatibility).toMatchObject({ status: 'REMOVED', breaking: false, severity: 'breaking' })
  })

  it('does not use a row with a member signature as the root type row', () => {
    const className = 'example.Type'
    const root = new JavaApiTreeBuilder({
      classKey: { className },
      source: javaApiDocument(
        javaApiElement(className, { elementType: 'INTERFACE' }),
        javaApiElement(className, { elementType: 'ENUM', member: 'void obsolete()' }),
      ),
    }).build().root

    expect(root?.value().typeKind).toBe('INTERFACE')
  })

  it('loads hierarchy, nested types, and field metadata from the enriched report', () => {
    const source = loadJavaApiSample('api-report-enriched')
    const className = 'com.example.catalog.service.LegacyOrderService'
    const root = new JavaApiTreeBuilder({ source, classKey: { className } }).build().root

    expect(root?.value()).toMatchObject({
      deprecated: true,
      superclass: 'com.example.catalog.service.AbstractOrderService',
      interfaces: ['com.example.catalog.repository.OrderRepository', 'com.example.catalog.audit.Auditable', 'java.io.Serializable'],
    })
    const nested = root?.childrenNodes().find(section => section.key === 'nested-classes')
    expect(nested?.childrenNodes().map(node => node.value())).toMatchObject([
      { className: className + '$Config', modifiers: ['public', 'static', 'final'] },
    ])
    const fields = root?.childrenNodes().find(section => section.key === 'fields')
    expect(fields?.childrenNodes().map(node => node.value())).toContainEqual(expect.objectContaining({
      name: 'lastOrder',
      type: 'com.example.catalog.model.Order',
      deprecated: true,
    }))
  })

  it('loads modified hierarchy and an annotation-only unchanged row from the enriched diff', () => {
    const source = loadJavaApiSample('api-diff-enriched')
    const className = 'com.example.catalog.service.OrderServiceImpl'
    const root = new JavaApiTreeBuilder({ source, classKey: { className } }).build().root
    expect(root?.value()).toMatchObject({
      superclass: 'com.example.catalog.service.BaseService',
      interfaces: ['com.example.catalog.repository.OrderRepository', 'com.example.catalog.audit.Auditable'],
      compatibility: { status: 'MODIFIED', breaking: true, severity: 'breaking' },
    })

    const marker = new JavaApiTreeBuilder({
      source,
      classKey: { className: 'com.example.catalog.audit.DeprecatedAuditMarker' },
    }).build().root
    expect(marker?.value()).toMatchObject({
      deprecated: true,
      compatibility: { status: 'UNCHANGED', changeTypes: ['ANNOTATION_DEPRECATED_ADDED'], severity: 'annotation' },
    })
  })

  it.each([
    {
      sample: 'api-report-enriched',
      className: 'com.example.catalog.service.OrderSummaryFacade',
      rootValue: { typeKind: 'CLASS', compatibility: { status: 'UNCHANGED', severity: undefined } },
      sections: {
        methods: [{
          name: 'summarize',
          type: 'com.example.catalog.model.OrderSummary',
          parameterTypes: ['com.example.catalog.model.OrderSummary'],
          compatibility: { severity: undefined },
        }],
      },
    },
    {
      sample: 'api-diff-enriched',
      className: 'com.example.catalog.service.NewCatalogClient',
      rootValue: { typeKind: 'CLASS', compatibility: { status: 'NEW', severity: 'non-breaking' } },
      sections: {
        methods: [{ name: 'getCatalogName', compatibility: { status: 'NEW', severity: 'non-breaking' } }],
      },
    },
    {
      sample: 'api-diff-enriched',
      className: 'com.example.catalog.model.OrderPriorityDiff',
      rootValue: { typeKind: 'ENUM', compatibility: { status: 'MODIFIED', severity: 'non-breaking' } },
      sections: {
        'enum-constants': [{
          name: 'URGENT',
          memberKind: 'ENUM_CONSTANT',
          compatibility: { status: 'NEW', severity: 'non-breaking' },
        }],
        fields: [{
          name: 'DEFAULT_WEIGHT',
          memberKind: 'FIELD',
          compatibility: { status: 'MODIFIED', severity: 'breaking' },
        }],
        methods: [{
          name: 'legacyRank',
          compatibility: { status: 'UNCHANGED', severity: 'annotation' },
        }, {
          name: 'rank',
          compatibility: { status: 'MODIFIED', severity: 'breaking' },
        }],
      },
    },
    {
      sample: 'api-diff-enriched',
      className: 'com.example.catalog.repository.CatalogRepository',
      rootValue: { typeKind: 'INTERFACE', compatibility: { status: 'MODIFIED', severity: undefined } },
      sections: {
        'nested-classes': [{
          className: 'com.example.catalog.repository.CatalogRepository$Cursor',
          memberKind: 'NESTED_CLASS',
          compatibility: { status: 'MODIFIED', changeTypes: [], severity: 'non-breaking' },
        }],
      },
    },
  ] as const)('builds enriched fixture class $className with its section and row changes', ({
    sample,
    className,
    rootValue,
    sections,
  }) => {
    const source = loadJavaApiSample(sample)
    const { root } = new JavaApiTreeBuilder({ source, classKey: { className } }).build()

    expect(root?.value()).toMatchObject({ className, ...rootValue })
    const sectionNodes = root?.childrenNodes() ?? []
    expect(sectionNodes.map(section => section.key)).toEqual(Object.keys(sections))
    const sectionValues = Object.fromEntries(
      sectionNodes.map(section => [section.key, section.childrenNodes().map(member => member.value())]),
    )
    expect(sectionValues).toMatchObject(sections)
  })

  // Status and change codes determine row color and severity; inherited-only changes produce no row diff.
  it.each(
    [
      ['an added type', 'NEW', [], false, 'add', 'green', 'non-breaking'],
      ['a removed type', 'REMOVED', [], true, 'remove', 'red', 'breaking'],
      ['a deprecation change', 'MODIFIED', ['ANNOTATION_DEPRECATED_ADDED'], false, 'replace', 'yellow', 'annotation'],
      ['deprecation on an unchanged type', 'UNCHANGED', ['ANNOTATION_DEPRECATED_ADDED'], false, 'replace', 'yellow', 'annotation'],
      ['a code on an unchanged type', 'UNCHANGED', ['CLASS_NOW_ABSTRACT'], false, 'replace', 'yellow', 'non-breaking'],
      ['an unchanged type', 'UNCHANGED', [], false, undefined, undefined, undefined],
      // A type modified only through its members has no row diff.
      ['a type changed only through members', 'MODIFIED', [], true, undefined, undefined, undefined],
    ] as const,
  )('resolves the row diff for %s', (_label, status, changeTypes, breaking, action, color, severity) => {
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
