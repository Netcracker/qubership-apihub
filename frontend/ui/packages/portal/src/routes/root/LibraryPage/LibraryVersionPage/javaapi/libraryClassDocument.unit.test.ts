import type {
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

  test.each(['example.$AutoValue_Order', '$AutoValue_Order', 'com$vendor.api.Order', 'scala.Option$'])(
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

  test('preserves trailing dollar signs in display names and enclosing class references', () => {
    const companionDetails: LibraryClassDetailsDto = {
      ...CURRENT,
      classId: 'scala.Outer$Companion$',
      qualifiedName: 'scala.Outer$Companion$',
      methods: [],
    }
    const items = toLibraryClassListItems([
      { ...ORDER, classId: 'scala.Option$', qualifiedName: 'scala.Option$' },
      { ...ORDER, classId: 'scala.Outer$Companion$', qualifiedName: 'scala.Outer$Companion$' },
    ])

    expect(items.map(item => ({ displayName: item.displayName, packageName: item.packageName }))).toEqual([
      { displayName: 'Option$', packageName: 'scala' },
      { displayName: 'Outer.Companion$', packageName: 'scala' },
    ])
    expect(toClassTypeRefs(companionDetails)).toStrictEqual([
      { qualifiedName: 'scala.Outer', className: 'scala.Outer' },
    ])
  })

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

  // Documents omit empty type references and retain nonempty references alongside the artifact rows.
  test('wraps rows with optional non-empty type references', () => {
    const rows = toClassReportRows(CURRENT)

    expect(toJavaApiDocument(rows)).toEqual({ artifacts: [{ changes: rows }] })
    expect(toJavaApiDocument(rows, [])).toStrictEqual({ artifacts: [{ changes: rows }] })
    const typeRefs = [{ qualifiedName: 'example.Other', className: 'example.Other' }]
    expect(toJavaApiDocument(rows, typeRefs)).toStrictEqual({ artifacts: [{ changes: rows }], typeRefs: typeRefs })
  })
})
