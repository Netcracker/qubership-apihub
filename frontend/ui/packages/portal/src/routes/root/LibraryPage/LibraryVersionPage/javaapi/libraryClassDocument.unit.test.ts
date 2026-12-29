import type {
  JavaModifier,
  LibraryChangeDto,
  LibraryClassDetailsDto,
  LibraryClassDto,
  LibraryFieldDto,
  LibraryMethodDto,
  LibraryTypeLinkDto,
} from '@portal/entities/libraries'

import {
  toClassReportRows,
  toClassTypeRefs,
  toDiffRows,
  toJavaApiDocument,
  toJdiffChangeRow,
  toJdiffFieldRow,
  toJdiffMemberRow,
  toJdiffTypeRow,
  toLibraryClassListItems,
} from './libraryClassDocument'

const ORDER: LibraryClassDto = {
  classId: 'example.Order',
  kind: 'class',
  qualifiedName: 'example.Order',
  modifiers: ['public'],
  deprecated: true,
  methodCount: 1,
  constructorCount: 2,
  fieldCount: 3,
}

const GET_NAME: LibraryMethodDto = {
  classId: ORDER.classId,
  methodId: 'getName()',
  name: 'getName',
  signature: 'java.lang.String getName()',
  modifiers: ['public'],
  deprecated: false,
}

const ORDER_CONSTRUCTOR: LibraryMethodDto = {
  ...GET_NAME,
  methodId: 'Order(java.lang.String)',
  name: 'Order',
  signature: 'Order(java.lang.String)',
}

const NAME_FIELD: LibraryFieldDto = {
  classId: ORDER.classId,
  name: 'name',
  type: 'java.lang.String',
  signature: 'java.lang.String name',
  modifiers: ['protected', 'final'],
  deprecated: true,
  enumConstant: false,
}

const CURRENT: LibraryClassDetailsDto = {
  ...ORDER,
  interfaces: [],
  methods: [GET_NAME],
  constructors: [],
  fields: [],
  nestedClasses: [],
}

const RETURN_TYPE_CHANGE: LibraryChangeDto = {
  changeId: 'return-type',
  classId: ORDER.classId,
  methodId: GET_NAME.methodId,
  changeType: 'changed',
  severity: 'breaking',
  details: {
    elementType: 'METHOD',
    member: 'java.lang.Object getName()',
    status: 'MODIFIED',
    changeTypes: ['METHOD_RETURN_TYPE_CHANGED'],
  },
}

describe('library class document', () => {
  // Hierarchy links prefer binary class IDs, fall back to qualified names, and omit blank targets.
  test.each<[string, LibraryTypeLinkDto, string | undefined]>([
    ['a local binary class ID', { qualifiedName: 'example.Outer.Base', classId: 'example.Outer$Base' }, 'example.Outer$Base'],
    ['an external qualified name', { qualifiedName: 'java.lang.Object' }, 'java.lang.Object'],
    ['a blank class ID', { qualifiedName: 'java.lang.Object', classId: '   ' }, 'java.lang.Object'],
    [
      'a blank qualified name with a valid class ID',
      { qualifiedName: '   ', classId: 'example.Outer$Base' },
      'example.Outer$Base',
    ],
    ['an empty qualified name', { qualifiedName: '' }, undefined],
    ['blank names', { qualifiedName: '   ', classId: '' }, undefined],
  ])('resolves hierarchy links from %s', (_case, superclass, expectedSuperclass) => {
    const details: LibraryClassDetailsDto = {
      ...CURRENT,
      superclass: superclass,
      interfaces: [
        { qualifiedName: 'example.Outer.Contract', classId: 'example.Outer$Contract' },
        { qualifiedName: 'java.io.Serializable' },
        { qualifiedName: 'java.lang.Cloneable', classId: '   ' },
        { qualifiedName: '' },
        { qualifiedName: '   ', classId: '   ' },
      ],
      nestedClasses: [{ classId: 'example.Order$Nested', kind: 'class' }],
    }

    const row = toJdiffTypeRow(details)
    expect(row.interfaces).toEqual(['example.Outer$Contract', 'java.io.Serializable', 'java.lang.Cloneable'])
    if (expectedSuperclass !== undefined) {
      expect(row.superclass).toBe(expectedSuperclass)
    } else {
      expect(row).not.toHaveProperty('superclass')
    }
    const rows = toClassReportRows(details)
    expect(rows[0]).toStrictEqual(row)
    expect(rows[1]).not.toHaveProperty('superclass')
    expect(rows[1]).not.toHaveProperty('interfaces')
  })

  // Missing hierarchy metadata stays absent, while explicitly empty interfaces remain an empty array.
  test('omits absent hierarchy keys on stubs and list rows and preserves explicitly empty interfaces', () => {
    for (const cls of [ORDER, { classId: ORDER.classId, kind: ORDER.kind }]) {
      expect(toJdiffTypeRow(cls)).not.toHaveProperty('superclass')
      expect(toJdiffTypeRow(cls)).not.toHaveProperty('interfaces')
    }
    expect(toJdiffTypeRow(CURRENT)).toHaveProperty('interfaces', [])
  })

  // Enum constants and alias fields retain their explicit flags even when both reference the containing enum.
  test('preserves an enum constant and a same-type alias field in class report rows', () => {
    const classId = 'com.example.Status'
    const details: LibraryClassDetailsDto = {
      ...CURRENT,
      classId: classId,
      qualifiedName: classId,
      kind: 'enum',
      methods: [],
      fields: [
        {
          ...NAME_FIELD,
          classId: classId,
          name: 'OPEN',
          type: classId,
          signature: `${classId} OPEN`,
          enumConstant: true,
        },
        {
          ...NAME_FIELD,
          classId: classId,
          name: 'DEFAULT',
          type: classId,
          signature: `${classId} DEFAULT`,
          enumConstant: false,
        },
      ],
    }

    expect(toClassReportRows(details)).toMatchObject([
      { className: classId, elementType: 'ENUM' },
      { elementType: 'FIELD', member: `${classId} OPEN`, name: 'OPEN', type: classId, enumConstant: true },
      { elementType: 'FIELD', member: `${classId} DEFAULT`, name: 'DEFAULT', type: classId, enumConstant: false },
    ])
  })

  test('preserves service order and DTO member counts', () => {
    const classes = ['a.b.A', 'a.B'].map(classId => ({ ...ORDER, classId: classId, qualifiedName: classId }))

    expect(toLibraryClassListItems(classes)).toMatchObject([
      { className: 'a.b.A', packageName: 'a.b', displayName: 'A', memberCount: 6 },
      { className: 'a.B', packageName: 'a', displayName: 'B', memberCount: 6 },
    ])
  })

  // Top-level and nested records retain the record element type in reports.
  test('preserves top-level and nested records in class report rows', () => {
    const details: LibraryClassDetailsDto = {
      ...CURRENT,
      kind: 'record',
      methods: [],
      nestedClasses: [{ classId: 'example.Order$Item', kind: 'record' }],
    }

    expect(toClassReportRows(details)).toMatchObject([
      { className: ORDER.classId, elementType: 'RECORD' },
      { className: 'example.Order$Item', elementType: 'RECORD' },
    ])
  })

  // Modifiers and deprecation are independent optional properties; omitting one preserves the other.
  test('omits missing type metadata and preserves either property independently', () => {
    const stub = { classId: ORDER.classId, kind: ORDER.kind }
    const expected = {
      className: ORDER.classId,
      elementType: 'CLASS',
      status: 'UNCHANGED',
      changeTypes: [],
      breaking: false,
    }

    expect(toJdiffTypeRow(stub)).toStrictEqual(expected)
    expect(toJdiffTypeRow({ ...stub, modifiers: [] })).toStrictEqual({ ...expected, modifiers: [] })
    expect(toJdiffTypeRow({ ...stub, deprecated: false })).toStrictEqual({ ...expected, deprecated: false })
  })

  // Nested type summaries omit unavailable metadata; signature references add no report rows.
  test('omits modifiers and deprecation on nested types and emits no referenced type stubs', () => {
    const rows = toClassReportRows({
      ...CURRENT,
      nestedClasses: [{ classId: 'example.Order$Builder', kind: 'class' }],
      methods: [{
        ...GET_NAME,
        typeRefs: [{ start: 0, end: 16, qualifiedName: 'java.lang.String', classId: 'java.lang.String' }],
      }],
    })

    expect(rows.map(row => row.className)).toEqual([ORDER.classId, 'example.Order$Builder', ORDER.classId])
    for (const row of rows.slice(1, 2)) {
      expect(row).not.toHaveProperty('modifiers')
      expect(row).not.toHaveProperty('deprecated')
    }
  })

  // Class details provide the complete report inventory, including nested types and members that reference them.
  test('builds the class, members, and nested types from details without the class list', () => {
    const details: LibraryClassDetailsDto = {
      ...CURRENT,
      constructors: [ORDER_CONSTRUCTOR],
      fields: [NAME_FIELD],
      methods: [{
        ...GET_NAME,
        methodId: 'getStatus()',
        name: 'getStatus',
        signature: 'example.Order$Status getStatus()',
        typeRefs: [{ start: 0, end: 20, qualifiedName: 'example.Order$Status', classId: 'example.Order$Status' }],
      }],
      nestedClasses: [
        { classId: 'example.Order$Builder', kind: 'class' },
        { classId: 'example.Order$Status', kind: 'enum' },
      ],
    }

    expect(toClassReportRows(details)).toEqual([
      toJdiffTypeRow(CURRENT),
      {
        className: 'example.Order$Builder',
        elementType: 'CLASS',
        status: 'UNCHANGED',
        changeTypes: [],
        breaking: false,
      },
      {
        className: 'example.Order$Status',
        elementType: 'ENUM',
        status: 'UNCHANGED',
        changeTypes: [],
        breaking: false,
      },
      {
        className: ORDER.classId,
        elementType: 'FIELD',
        member: NAME_FIELD.signature,
        name: NAME_FIELD.name,
        type: NAME_FIELD.type,
        enumConstant: NAME_FIELD.enumConstant,
        modifiers: NAME_FIELD.modifiers,
        deprecated: NAME_FIELD.deprecated,
        status: 'UNCHANGED',
        changeTypes: [],
        breaking: false,
      },
      toJdiffMemberRow(ORDER_CONSTRUCTOR, 'CONSTRUCTOR'),
      toJdiffMemberRow(details.methods[0], 'METHOD'),
    ])
  })

  test('skips references with whitespace-only class IDs', () => {
    expect(toClassTypeRefs({
      ...CURRENT,
      interfaces: [{ qualifiedName: 'example.Invalid', classId: '   ' }],
    })).toEqual([])
  })

  // An invalid qualified name must not suppress a later valid reference for the same class ID.
  test('keeps a valid reference after a blank qualified name for the same class ID', () => {
    expect(toClassTypeRefs({
      ...CURRENT,
      interfaces: [
        { qualifiedName: '   ', classId: 'example.Valid', kind: 'enum' },
        { qualifiedName: 'example.Valid', classId: 'example.Valid', kind: 'interface' },
      ],
    })).toStrictEqual([
      { qualifiedName: 'example.Valid', className: 'example.Valid', typeKind: 'INTERFACE' },
    ])
  })

  test('preserves unique alias pairs in order and shares the kind across aliases', () => {
    const classId = 'example.Outer$Inner'
    expect(toClassTypeRefs({
      ...CURRENT,
      interfaces: [
        { qualifiedName: 'example.Outer.Inner', classId: classId },
        { qualifiedName: 'example.Other', classId: 'example.Other' },
        { qualifiedName: classId, classId: classId, kind: 'interface' },
        { qualifiedName: 'example.Outer.Inner', classId: classId },
      ],
    })).toStrictEqual([
      { qualifiedName: 'example.Outer.Inner', className: classId, typeKind: 'INTERFACE' },
      { qualifiedName: 'example.Other', className: 'example.Other' },
      { qualifiedName: classId, className: classId, typeKind: 'INTERFACE' },
    ])
  })

  // Nested binary names produce enclosing class references without adding report rows.
  test('collects enclosing classes as references without adding stub rows', () => {
    const details: LibraryClassDetailsDto = {
      ...CURRENT,
      classId: 'example.Order$Item$Price',
      qualifiedName: 'example.Order$Item$Price',
      methods: [],
    }

    expect(toClassReportRows(details)).toEqual([toJdiffTypeRow(details)])
    expect(toClassTypeRefs(details)).toStrictEqual([
      { qualifiedName: 'example.Order$Item', className: 'example.Order$Item' },
      { qualifiedName: 'example.Order', className: 'example.Order' },
    ])
  })

  test.each(['example.$AutoValue_Order', '$AutoValue_Order', 'com$vendor.api.Order'])(
    'adds no enclosing class for the top-level type %s',
    classId => {
      const details: LibraryClassDetailsDto = {
        ...CURRENT,
        classId: classId,
        qualifiedName: classId,
        methods: [],
      }

      expect(toClassReportRows(details)).toEqual([toJdiffTypeRow(details)])
      expect(toClassTypeRefs(details)).toEqual([])
    },
  )

  // References retain first-seen order and acquire later kind metadata; duplicate nested types produce one report row.
  test('collects hierarchy, nested, and enclosing refs in first-seen order and upgrades missing kinds', () => {
    const nested = { classId: 'example.Outer$Inner$Helper', kind: 'annotation' } as const
    const details: LibraryClassDetailsDto = {
      ...CURRENT,
      classId: 'example.Outer$Inner',
      superclass: { qualifiedName: 'example.Outer', classId: 'example.Outer' },
      interfaces: [
        { qualifiedName: 'java.io.Serializable' },
        { qualifiedName: 'example.Contract', classId: 'example.Contract', kind: 'interface' },
      ],
      methods: [{
        ...GET_NAME,
        typeRefs: [
          { start: 0, end: 13, qualifiedName: 'example.Outer', classId: 'example.Outer', kind: 'enum' },
          { start: 0, end: 26, qualifiedName: 'example.Outer.Inner.Helper', classId: nested.classId },
        ],
      }],
      nestedClasses: [nested, nested],
    }

    expect(toClassTypeRefs(details)).toStrictEqual([
      { qualifiedName: 'example.Outer', className: 'example.Outer', typeKind: 'ENUM' },
      { qualifiedName: 'example.Contract', className: 'example.Contract', typeKind: 'INTERFACE' },
      { qualifiedName: 'example.Outer.Inner.Helper', className: nested.classId, typeKind: 'ANNOTATION' },
      { qualifiedName: nested.classId, className: nested.classId, typeKind: 'ANNOTATION' },
    ])
    expect(toClassReportRows(details).filter(row => row.className === nested.classId)).toHaveLength(1)
    expect(toDiffRows(details, []).filter(row => row.className === nested.classId)).toEqual([toJdiffTypeRow(nested)])
  })

  test('returns no rows or references without class details', () => {
    expect(toClassReportRows(null)).toEqual([])
    expect(toClassTypeRefs(null)).toEqual([])
  })

  test('distinguishes a constructor from a same-named method', () => {
    const classId = 'pkg.Widget'
    const ctor = { ...GET_NAME, classId: classId, name: 'Widget', methodId: 'Widget()', signature: 'Widget()' }
    const method = { ...ctor, signature: 'pkg.Widget Widget()' }
    const change: LibraryChangeDto = {
      ...RETURN_TYPE_CHANGE,
      classId: classId,
      methodId: ctor.methodId,
      details: { elementType: 'CONSTRUCTOR', member: ctor.signature, status: 'REMOVED' },
    }

    const rows = toDiffRows({ ...CURRENT, classId: classId, constructors: [ctor], methods: [method] }, [change])
    expect(rows.slice(1)).toEqual([
      toJdiffChangeRow(change),
      toJdiffMemberRow(method, 'METHOD'),
    ])
  })

  test('matches parameter comma spacing without a shared method ID', () => {
    const method = { ...GET_NAME, methodId: 'foo(int,long)', name: 'foo', signature: 'void foo(int, long)' }
    const change: LibraryChangeDto = {
      ...RETURN_TYPE_CHANGE,
      methodId: undefined,
      details: { elementType: 'METHOD', member: 'void foo(int,long)', status: 'REMOVED' },
    }

    expect(toDiffRows({ ...CURRENT, methods: [method] }, [change])).toEqual([
      toJdiffTypeRow(CURRENT),
      toJdiffChangeRow(change),
    ])
  })

  test('prefers a shared method ID when the member signature changes', () => {
    const change: LibraryChangeDto = {
      ...RETURN_TYPE_CHANGE,
      details: { elementType: 'METHOD', member: 'java.lang.String getName(int)' },
    }

    expect(toDiffRows(CURRENT, [change])).toEqual([
      toJdiffTypeRow(CURRENT),
      { ...toJdiffMemberRow(GET_NAME, 'METHOD'), ...toJdiffChangeRow(change) },
    ])
  })

  test.each([
    ['missing', { elementType: 'METHOD' }],
    ['whitespace-only', { elementType: 'METHOD', member: ' \t ' }],
  ])('keeps the inventory signature when a method ID matches and the member is %s', (_label, details) => {
    const change: LibraryChangeDto = {
      ...RETURN_TYPE_CHANGE,
      details: { ...details, changeTypes: ['METHOD_RETURN_TYPE_CHANGED'] },
    }

    expect(toDiffRows(CURRENT, [change])).toEqual([
      toJdiffTypeRow(CURRENT),
      { ...toJdiffMemberRow(GET_NAME, 'METHOD'), ...toJdiffChangeRow(change), member: GET_NAME.signature },
    ])
  })

  test('keeps the first occurrence of a change ID', () => {
    const replay = { ...RETURN_TYPE_CHANGE, details: { elementType: 'METHOD', member: 'void other()' } }
    expect(toDiffRows(CURRENT, [RETURN_TYPE_CHANGE, replay])).toEqual(toDiffRows(CURRENT, [RETURN_TYPE_CHANGE]))
  })

  test('merges distinct change rows for a method in first-seen code order', () => {
    const breaking = {
      ...RETURN_TYPE_CHANGE,
      details: {
        ...RETURN_TYPE_CHANGE.details,
        changeTypes: ['METHOD_RETURN_TYPE_CHANGED', 'METHOD_LESS_ACCESSIBLE'],
        binaryCompatible: false,
        sourceCompatible: true,
        semver: 'MAJOR',
        details: 'Changed return type',
      },
    }
    const annotation: LibraryChangeDto = {
      ...RETURN_TYPE_CHANGE,
      changeId: 'deprecated',
      changeType: 'deprecated',
      severity: 'annotation',
      details: {
        elementType: 'METHOD',
        member: GET_NAME.signature,
        changeTypes: ['ANNOTATION_DEPRECATED_ADDED', 'METHOD_LESS_ACCESSIBLE'],
        binaryCompatible: true,
        sourceCompatible: false,
        semver: 'PATCH',
        deprecated: true,
        details: 'Deprecated',
      },
    }

    const [, row] = toDiffRows(CURRENT, [breaking, annotation])
    expect(row).toMatchObject({
      severity: 'breaking',
      status: 'MODIFIED',
      changeTypes: ['METHOD_RETURN_TYPE_CHANGED', 'METHOD_LESS_ACCESSIBLE', 'ANNOTATION_DEPRECATED_ADDED'],
      breaking: true,
      binaryCompatible: false,
      sourceCompatible: false,
      semver: 'MAJOR',
      deprecated: true,
      details: 'Changed return type\nDeprecated',
    })
  })

  test.each([
    [false, true, true],
    [true, false, true],
    [undefined, false, false],
    [false, undefined, false],
    [undefined, undefined, undefined],
  ])('merges deprecation values %s and %s to %s', (first, second, expected) => {
    const [row] = toDiffRows(undefined, [
      { ...RETURN_TYPE_CHANGE, details: { ...RETURN_TYPE_CHANGE.details, deprecated: first } },
      { ...RETURN_TYPE_CHANGE, changeId: 'second', details: { ...RETURN_TYPE_CHANGE.details, deprecated: second } },
    ])

    expect(row.deprecated).toBe(expected)
  })

  test('omits details when all merged messages are blank', () => {
    const [row] = toDiffRows(undefined, [
      { ...RETURN_TYPE_CHANGE, details: { ...RETURN_TYPE_CHANGE.details, details: ' \t ' } },
      { ...RETURN_TYPE_CHANGE, changeId: 'second', details: { ...RETURN_TYPE_CHANGE.details, details: '' } },
    ])

    expect(row).not.toHaveProperty('details')
  })

  test('retains unchanged nested inventory alongside matching and removed nested changes', () => {
    const nested = { classId: 'example.Order$Item', kind: 'record' } as const
    const changed = { classId: 'example.Order$Builder', kind: 'class' } as const
    const removed = { classId: 'example.Order$Legacy', kind: 'enum' } as const
    const rows = toDiffRows({ ...CURRENT, nestedClasses: [nested, changed, nested] }, [RETURN_TYPE_CHANGE], [
      { ...changed, status: 'changed', severity: 'non-breaking' },
      { ...removed, status: 'removed', severity: 'breaking' },
    ])

    expect(rows.filter(row => [nested.classId, changed.classId, removed.classId].some(id => id === row.className)))
      .toEqual([
        toJdiffTypeRow(nested),
        { ...toJdiffTypeRow(changed), status: 'MODIFIED', severity: 'non-breaking' },
        { ...toJdiffTypeRow(removed), status: 'REMOVED', severity: 'breaking', breaking: true },
      ])
  })

  // Signature matching ignores generic return types while retaining parameter types to identify the method.
  test('erases generic return types without losing parameter types when methodId is missing', () => {
    const method = {
      ...GET_NAME,
      methodId: 'convert(java.lang.Class<T>)',
      signature: '<T> T convert(java.lang.Class<T>)',
    }
    const change: LibraryChangeDto = {
      ...RETURN_TYPE_CHANGE,
      methodId: undefined,
      details: { elementType: 'METHOD', member: 'java.util.Map<K, V> convert(java.lang.Class<T>)' },
    }

    expect(toDiffRows({ ...CURRENT, methods: [method] }, [change])).toEqual([
      toJdiffTypeRow(CURRENT),
      { ...toJdiffMemberRow(method, 'METHOD'), ...toJdiffChangeRow(change) },
    ])
  })

  // Changes replace their matching inventory rows while preserving inventory order.
  test('replaces type and constructor rows in inventory order', () => {
    const constructorChange: LibraryChangeDto = {
      ...RETURN_TYPE_CHANGE,
      changeId: 'constructor',
      methodId: undefined,
      details: { elementType: 'CONSTRUCTOR', member: ORDER_CONSTRUCTOR.signature },
    }
    const typeChange: LibraryChangeDto = {
      ...RETURN_TYPE_CHANGE,
      changeId: 'type',
      methodId: undefined,
      details: { elementType: 'CLASS', changeTypes: ['CLASS_NOW_ABSTRACT'] },
    }

    expect(toDiffRows({ ...CURRENT, constructors: [ORDER_CONSTRUCTOR] }, [constructorChange, typeChange])).toEqual([
      { ...toJdiffTypeRow(CURRENT), ...toJdiffChangeRow(typeChange) },
      { ...toJdiffMemberRow(ORDER_CONSTRUCTOR, 'CONSTRUCTOR'), ...toJdiffChangeRow(constructorChange) },
      toJdiffMemberRow(GET_NAME, 'METHOD'),
    ])
  })

  // New and modified class rows inherit inventory metadata; explicit change metadata overrides it.
  test.each(['MODIFIED', 'NEW'])('preserves class inventory metadata for %s and honors explicit overrides', status => {
    const current: LibraryClassDetailsDto = {
      ...CURRENT,
      superclass: { qualifiedName: 'example.Base' },
      interfaces: [{ qualifiedName: 'example.Contract' }],
    }
    const change: LibraryChangeDto = {
      ...RETURN_TYPE_CHANGE,
      details: { elementType: 'CLASS', status: status, changeTypes: ['CLASS_NOW_ABSTRACT'] },
    }

    expect(toDiffRows(current, [change])[0]).toStrictEqual({
      ...toJdiffTypeRow(current),
      ...toJdiffChangeRow(change),
    })
    const modifiers: JavaModifier[] = []
    const overrides = {
      modifiers: modifiers,
      deprecated: false,
      superclass: 'example.OtherBase',
      interfaces: [],
    }
    const overridden = { ...change, details: { ...change.details, ...overrides } }
    expect(toDiffRows(current, [overridden])[0]).toMatchObject(overrides)
  })

  // A changed field type matches by name and clears the old type when the change supplies no replacement type.
  test.each([
    ['a missing name', undefined],
    ['an empty name', ''],
    ['a blank name', '   '],
    ['an explicit name', 'name'],
  ] as const)(
    'matches a field type change with %s and omits stale type metadata',
    (_case, name) => {
      const details = {
        elementType: 'FIELD',
        member: 'int name',
        status: 'MODIFIED',
        changeTypes: ['FIELD_TYPE_CHANGED'],
        ...(name !== undefined ? { name: name } : {}),
      }
      const change = { ...RETURN_TYPE_CHANGE, details: details }
      const rows = toDiffRows({ ...CURRENT, fields: [NAME_FIELD] }, [change])
      const fields = rows.filter(row => row.elementType === 'FIELD')

      expect(fields).toHaveLength(1)
      expect(fields[0]).toMatchObject({
        ...toJdiffChangeRow(change),
        modifiers: NAME_FIELD.modifiers,
        deprecated: NAME_FIELD.deprecated,
        name: NAME_FIELD.name,
        enumConstant: false,
      })
      expect(fields[0]).not.toHaveProperty('type')
    },
  )

  // Explicit field metadata overrides inventory values, including empty arrays and false; undefined keys remain absent.
  test('honors explicit field metadata and omits undefined optional keys when merging', () => {
    const modifiers: JavaModifier[] = []
    const details = {
      elementType: 'FIELD',
      member: 'int name',
      name: 'name',
      type: 'int',
      enumConstant: true,
      modifiers: modifiers,
      deprecated: false,
      semver: undefined,
    }
    const change = { ...RETURN_TYPE_CHANGE, details: details }
    const [, row] = toDiffRows({ ...CURRENT, fields: [NAME_FIELD] }, [change])

    expect(row).toMatchObject({
      member: 'int name',
      name: 'name',
      type: 'int',
      enumConstant: true,
      modifiers: [],
      deprecated: false,
    })
    expect(row).not.toHaveProperty('semver')
    expect(Object.values(row)).not.toContain(undefined)
  })

  test.each([
    ['NEW', 'REMOVED', 'REMOVED', 'NONE', 'PATCH', 'PATCH'],
    ['MODIFIED', 'NEW', 'NEW', 'MINOR', 'PATCH', 'MINOR'],
    ['MODIFIED', 'UNCHANGED', 'MODIFIED', 'MAJOR', 'MINOR', 'MAJOR'],
  ])('merges %s and %s as %s with SemVer priority', (firstStatus, secondStatus, status, firstSemver, secondSemver, semver) => {
    const row = { ...RETURN_TYPE_CHANGE, severity: 'annotation' }
    const details = { elementType: 'FIELD', member: NAME_FIELD.signature, details: 'Shared note' }
    const [, field] = toDiffRows({ ...CURRENT, fields: [NAME_FIELD] }, [
      {
        ...row,
        details: {
          ...details,
          status: firstStatus,
          changeTypes: ['ANNOTATION_DEPRECATED_ADDED'],
          semver: firstSemver,
        },
      },
      {
        ...row,
        changeId: 'field-2',
        severity: 'non-breaking',
        details: {
          ...details,
          status: secondStatus,
          changeTypes: ['FIELD_TYPE_CHANGED'],
          semver: secondSemver,
          binaryCompatible: true,
        },
      },
    ])
    expect(field).toMatchObject({
      status: status,
      semver: semver,
      severity: 'non-breaking',
      binaryCompatible: true,
      details: 'Shared note',
    })
  })

  // An unchanged field signature retains the structured inventory type when the incoming type is absent or blank.
  test.each([
    ['a missing incoming type', undefined],
    ['an empty incoming type', ''],
    ['a blank incoming type', '   '],
  ] as const)(
    'preserves the structured field type with %s when the signature stays unchanged',
    (_case, type) => {
      const field = { ...NAME_FIELD, type: 'java.util.List<java.lang.String>', signature: 'java.util.List name' }
      const change = {
        ...RETURN_TYPE_CHANGE,
        details: { elementType: 'FIELD', member: field.signature, status: 'MODIFIED', type: type },
      }

      expect(toDiffRows({ ...CURRENT, fields: [field] }, [change])[1]).toStrictEqual({
        ...toJdiffFieldRow(field),
        ...toJdiffChangeRow(change),
        type: field.type,
      })
    },
  )

  // Empty and blank superclass changes retain the existing inventory superclass.
  test.each([
    ['an empty incoming superclass', ''],
    ['a blank incoming superclass', '   '],
  ])('preserves the inventory superclass with %s', (_case, superclass) => {
    const current: LibraryClassDetailsDto = {
      ...CURRENT,
      superclass: { qualifiedName: 'example.Base' },
    }
    const change: LibraryChangeDto = {
      ...RETURN_TYPE_CHANGE,
      details: { elementType: 'CLASS', status: 'MODIFIED', superclass: superclass, changeTypes: ['SUPERCLASS_REMOVED'] },
    }

    expect(toDiffRows(current, [change])[0]).toStrictEqual({
      ...toJdiffTypeRow(current),
      ...toJdiffChangeRow(change),
      superclass: 'example.Base',
    })
  })

  // Removed rows retain only change metadata even when their keys match current inventory entries.
  test.each(['CLASS', 'METHOD', 'FIELD'])(
    'uses only change metadata for a removed %s sharing an inventory key',
    elementType => {
      const member = elementType === 'METHOD' ? GET_NAME.signature : NAME_FIELD.signature
      const change: LibraryChangeDto = {
        ...RETURN_TYPE_CHANGE,
        details: {
          elementType: elementType,
          ...(elementType !== 'CLASS' ? { member: member } : {}),
          status: 'REMOVED',
        },
      }
      const rows = toDiffRows({ ...CURRENT, fields: [NAME_FIELD] }, [change])
      const row = rows.find(row => row.status === 'REMOVED')

      expect(row).toStrictEqual(toJdiffChangeRow(change))
      for (const key of ['modifiers', 'deprecated', 'superclass', 'interfaces', 'name', 'type', 'enumConstant']) {
        expect(row).not.toHaveProperty(key)
      }
    },
  )

  // Unmatched removals follow current inventory rows and retain only their own change metadata.
  test('appends removed methods and fields after inventory rows without inheriting metadata', () => {
    const removed: LibraryChangeDto = {
      ...RETURN_TYPE_CHANGE,
      methodId: 'clear()',
      changeType: 'removed',
      details: { elementType: 'METHOD', member: 'void clear()', status: 'REMOVED' },
    }
    const field: LibraryChangeDto = {
      ...RETURN_TYPE_CHANGE,
      changeId: 'field',
      methodId: undefined,
      details: { elementType: 'FIELD', member: 'java.lang.String name', status: 'REMOVED' },
    }

    expect(toDiffRows(CURRENT, [removed, field])).toEqual([
      toJdiffTypeRow(CURRENT),
      toJdiffMemberRow(GET_NAME, 'METHOD'),
      toJdiffChangeRow(removed),
      toJdiffChangeRow(field),
    ])
  })

  // When type details are absent, the first member change with a known kind supplies the fallback type row.
  test.each(
    [
      ['interface', 'INTERFACE'],
      ['record', 'RECORD'],
    ] as const,
  )('uses the first member row with kind %s for a type row when class details are missing', (kind, elementType) => {
    const removed: LibraryChangeDto = {
      ...RETURN_TYPE_CHANGE,
      kind: kind,
      changeId: 'clear',
      methodId: 'clear()',
      changeType: 'removed',
      details: { elementType: 'METHOD', member: 'void clear()', status: 'REMOVED' },
    }

    expect(toDiffRows(undefined, [RETURN_TYPE_CHANGE, removed])).toEqual([
      toJdiffChangeRow(RETURN_TYPE_CHANGE),
      toJdiffChangeRow(removed),
      {
        className: ORDER.classId,
        elementType: elementType,
        status: 'UNCHANGED',
        changeTypes: [],
        breaking: false,
      },
    ])
  })

  // Nested changes map their status and preserve explicit severity, including annotation-only changes.
  test('appends nested type rows with their status and explicit severity', () => {
    expect(toDiffRows(CURRENT, [], [
      { classId: 'example.Order$Added', kind: 'interface', status: 'added', severity: 'non-breaking' },
      { classId: 'example.Order$Removed', kind: 'enum', status: 'removed', severity: 'breaking' },
      { classId: 'example.Order$Changed', kind: 'annotation', status: 'changed', severity: 'annotation' },
      { classId: 'example.Order$Item', kind: 'record', status: 'added', severity: 'non-breaking' },
    ])).toEqual([
      toJdiffTypeRow(CURRENT),
      toJdiffMemberRow(GET_NAME, 'METHOD'),
      {
        className: 'example.Order$Added',
        elementType: 'INTERFACE',
        status: 'NEW',
        changeTypes: [],
        breaking: false,
        severity: 'non-breaking',
      },
      {
        className: 'example.Order$Removed',
        elementType: 'ENUM',
        status: 'REMOVED',
        changeTypes: [],
        breaking: true,
        severity: 'breaking',
      },
      {
        className: 'example.Order$Changed',
        elementType: 'ANNOTATION',
        status: 'MODIFIED',
        changeTypes: [],
        breaking: false,
        severity: 'annotation',
      },
      {
        className: 'example.Order$Item',
        elementType: 'RECORD',
        status: 'NEW',
        changeTypes: [],
        breaking: false,
        severity: 'non-breaking',
      },
    ])
  })

  // A nested summary must not duplicate a type row already supplied by a detailed change.
  test('keeps an existing type row when nested changes contain the same class', () => {
    const change: LibraryChangeDto = {
      ...RETURN_TYPE_CHANGE,
      classId: 'example.Order$Builder',
      methodId: undefined,
      details: { elementType: 'CLASS', status: 'MODIFIED', changeTypes: ['CLASS_NOW_ABSTRACT'] },
    }

    expect(toDiffRows(CURRENT, [change], [
      { classId: change.classId, kind: 'class', status: 'changed', severity: 'breaking' },
    ])).toEqual([
      toJdiffTypeRow(CURRENT),
      toJdiffMemberRow(GET_NAME, 'METHOD'),
      toJdiffChangeRow(change),
    ])
  })

  // Explicit severity determines the breaking flag while compatibility details remain intact.
  test.each(
    [
      ['breaking', true],
      ['non-breaking', false],
      ['annotation', false],
    ] as const,
  )('derives breaking from %s severity and preserves runtime compatibility details', (severity, breaking) => {
    const details = {
      elementType: 'CLASS',
      binaryCompatible: false,
      sourceCompatible: true,
      semver: 'MAJOR',
      details: 'Compatibility note',
      breaking: !breaking,
    }

    expect(toJdiffChangeRow({ ...RETURN_TYPE_CHANGE, severity, details })).toEqual({
      ...details,
      className: ORDER.classId,
      status: 'MODIFIED',
      changeTypes: [],
      breaking: breaking,
      severity: severity,
    })
  })

  // Missing status derives from the change type; deprecation adds its annotation change type.
  test.each([
    ['added', 'NEW'],
    ['removed', 'REMOVED'],
    ['deprecated', 'UNCHANGED'],
    ['changed', 'MODIFIED'],
  ] as const)('derives the row status from a %s change when details omit it', (changeType, status) => {
    const row = toJdiffChangeRow({ ...RETURN_TYPE_CHANGE, changeType: changeType, details: { elementType: 'METHOD' } })
    expect(row.status).toBe(status)
    expect(row.changeTypes).toEqual(changeType === 'deprecated' ? ['ANNOTATION_DEPRECATED_ADDED'] : [])
  })

  test('preserves explicit status and change types for a deprecated change', () => {
    expect(toJdiffChangeRow({
      ...RETURN_TYPE_CHANGE,
      changeType: 'deprecated',
      details: { elementType: 'METHOD', status: 'MODIFIED', changeTypes: ['METHOD_NOW_DEPRECATED'] },
    })).toMatchObject({ status: 'MODIFIED', changeTypes: ['METHOD_NOW_DEPRECATED'] })
  })

  test('falls back from a blank status and refines a case-insensitive class kind', () => {
    const change: LibraryChangeDto = {
      ...RETURN_TYPE_CHANGE,
      kind: 'INTERFACE',
      changeType: 'removed',
      details: { elementType: 'CLASS', status: ' \t ' },
    }
    expect(toJdiffChangeRow(change)).toMatchObject({ elementType: 'INTERFACE', status: 'REMOVED' })
  })

  test.each([
    [undefined, true, ['ANNOTATION_DEPRECATED_ADDED'], 'breaking'],
    ['unrecognized', true, [], 'breaking'],
    [undefined, false, ['ANNOTATION_DEPRECATED_ADDED'], 'annotation'],
    [undefined, undefined, ['METHOD_RETURN_TYPE_CHANGED', 'ANNOTATION_DEPRECATED_ADDED'], 'non-breaking'],
    [undefined, false, [], 'non-breaking'],
  ] as const)('derives severity from breaking and change codes with severity %s', (severity, breaking, changeTypes, expected) => {
    const change: LibraryChangeDto = {
      ...RETURN_TYPE_CHANGE,
      severity: severity,
      details: { ...RETURN_TYPE_CHANGE.details, breaking: breaking, changeTypes: changeTypes },
    }
    expect(toJdiffChangeRow(change)).toMatchObject({ severity: expected, breaking: expected === 'breaking' })
  })

  test('keeps distinct omitted-member methods separate, preserves overload keys, and falls back to methodId when unmatched', () => {
    const firstRemoved: LibraryChangeDto = {
      classId: CURRENT.classId,
      changeId: 'removed-a',
      changeType: 'removed',
      methodId: 'alpha()',
      details: { elementType: 'METHOD', changeTypes: ['METHOD_REMOVED'] },
    }
    const secondRemoved: LibraryChangeDto = {
      classId: CURRENT.classId,
      changeId: 'removed-b',
      changeType: 'removed',
      methodId: 'beta(int)',
      details: { elementType: 'METHOD', changeTypes: ['METHOD_REMOVED'] },
    }
    const modifiedNoMember: LibraryChangeDto = {
      classId: CURRENT.classId,
      changeId: 'modified-no-member',
      changeType: 'changed',
      methodId: 'gamma()',
      details: { elementType: 'METHOD', status: 'MODIFIED' },
    }

    const rows = toDiffRows(CURRENT, [firstRemoved, secondRemoved, modifiedNoMember])

    expect(rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ elementType: 'METHOD', member: 'alpha()', status: 'REMOVED' }),
      expect.objectContaining({ elementType: 'METHOD', member: 'beta(int)', status: 'REMOVED' }),
      expect.objectContaining({ elementType: 'METHOD', member: 'gamma()', status: 'MODIFIED' }),
    ]))
  })

  test('does not overwrite an existing overload index when a methodId-matched change updates its signature', () => {
    const otherMethod = {
      ...GET_NAME,
      methodId: 'getName(java.lang.String)',
      signature: 'java.lang.String getName(java.lang.String)',
    }
    const detailsWithOverload = { ...CURRENT, methods: [GET_NAME, otherMethod] }
    const renamedByMethodId: LibraryChangeDto = {
      ...RETURN_TYPE_CHANGE,
      changeId: 'first',
      details: { elementType: 'METHOD', member: 'int getName(java.lang.String)', changeTypes: ['METHOD_RETURN_TYPE_CHANGED'] },
    }
    const secondOverloadChange: LibraryChangeDto = {
      classId: CURRENT.classId,
      changeId: 'second',
      changeType: 'changed',
      details: { elementType: 'METHOD', member: 'java.lang.String getName(java.lang.String)', changeTypes: ['METHOD_NOW_FINAL'] },
    }

    const rows = toDiffRows(detailsWithOverload, [renamedByMethodId, secondOverloadChange])
    const methodRows = rows.filter(row => row.elementType === 'METHOD')

    expect(methodRows).toHaveLength(2)
    expect(methodRows[0].changeTypes).toEqual(['METHOD_RETURN_TYPE_CHANGED'])
    expect(methodRows[1].changeTypes).toEqual(['METHOD_NOW_FINAL'])
  })

  test('falls back to changeType status when details.status is unrecognized', () => {
    const invalidStatusChange: LibraryChangeDto = {
      ...RETURN_TYPE_CHANGE,
      changeType: 'changed',
      details: { ...RETURN_TYPE_CHANGE.details, status: 'BOGUS' },
    }

    expect(toJdiffChangeRow(invalidStatusChange).status).toBe('MODIFIED')
  })

  test('excludes inherited type changes and unchanged rows without codes', () => {
    const inherited: LibraryChangeDto = {
      ...RETURN_TYPE_CHANGE,
      changeId: 'inherited',
      details: { elementType: 'CLASS', status: 'MODIFIED', details: '  ' },
    }
    const unchanged: LibraryChangeDto = {
      ...RETURN_TYPE_CHANGE,
      changeId: 'unchanged',
      details: { elementType: 'METHOD', member: 'void ignored()', status: 'UNCHANGED' },
    }
    expect(toDiffRows(CURRENT, [inherited, unchanged, RETURN_TYPE_CHANGE])).toEqual(
      toDiffRows(CURRENT, [RETURN_TYPE_CHANGE]),
    )
  })

  // Documents omit empty type references and retain nonempty references alongside the artifact rows.
  test('wraps rows with optional non-empty type references', () => {
    const rows = toClassReportRows(CURRENT)

    expect(toJavaApiDocument(rows)).toEqual({ artifacts: [{ changes: rows }] })
    expect(toJavaApiDocument(rows, [])).toStrictEqual({ artifacts: [{ changes: rows }] })
    const typeRefs = [{ qualifiedName: 'example.Other', className: 'example.Other' }]
    expect(toJavaApiDocument(rows, typeRefs)).toStrictEqual({ artifacts: [{ changes: rows }], typeRefs: typeRefs })
  })
})
