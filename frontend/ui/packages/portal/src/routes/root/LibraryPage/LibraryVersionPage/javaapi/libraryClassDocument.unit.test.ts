import { JavaApiClassListBuilder, type JavaApiClassListItem } from '@netcracker/qubership-apihub-api-doc-viewer'

import type {
  JavaModifier,
  LibraryChangeDto,
  LibraryClassDetailsDto,
  LibraryClassDto,
  LibraryFieldDto,
  LibraryMethodDto,
  LibrarySignatureTypeRefDto,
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
  withMemberCounts,
} from './libraryClassDocument'

// The viewer is ESM-only in this Jest suite; isolate the adapter from the builder's package/name sorting.
jest.mock('@netcracker/qubership-apihub-api-doc-viewer', () => ({
  JavaApiClassListBuilder: class {
    build(): JavaApiClassListItem[] {
      return []
    }
  },
}))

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

  // The explicit enumConstant flag distinguishes enum constants from ordinary fields of the same type.
  test.each([true, false])('propagates structured field properties with enumConstant %s', enumConstant => {
    const field: LibraryFieldDto = { ...NAME_FIELD, enumConstant: enumConstant }

    expect(toJdiffFieldRow(field)).toMatchObject({
      member: field.signature,
      name: field.name,
      type: field.type,
      enumConstant: enumConstant,
    })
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

  // The adapter restores service order after viewer sorting and associates counts by class ID.
  test('restores service order when the builder sorts classes differently', () => {
    const classes = ['a.b.A', 'a.B'].map(classId => ({ ...ORDER, classId: classId, qualifiedName: classId }))
    const items: JavaApiClassListItem[] = [...classes].reverse().map(cls => ({
      className: cls.classId,
      displayName: cls.classId.slice(cls.classId.lastIndexOf('.') + 1),
      packageName: cls.classId.slice(0, cls.classId.lastIndexOf('.')),
      typeKind: 'CLASS',
      memberCount: 0,
      memberKindCounts: { FIELD: 0, CONSTRUCTOR: 0, METHOD: 0 },
      changeCounts: { breaking: 0, 'non-breaking': 0, annotation: 0 },
      changes: [],
      elements: [],
    }))
    const build = jest.spyOn(JavaApiClassListBuilder.prototype, 'build').mockReturnValueOnce(items)

    const result = toLibraryClassListItems(classes)

    expect(result.map(item => item.className)).toEqual(classes.map(cls => cls.classId))
    expect(result.map(item => item.memberCount)).toEqual([6, 6])
    build.mockRestore()
  })

  // Member counts come from the matching class DTO rather than its position in the input.
  test('maps all three member counts from the DTO with the same class name', () => {
    const item: JavaApiClassListItem = {
      className: ORDER.classId,
      displayName: 'Order',
      packageName: 'example',
      typeKind: 'CLASS',
      memberCount: 0,
      memberKindCounts: { FIELD: 0, CONSTRUCTOR: 0, METHOD: 0 },
      changeCounts: { breaking: 0, 'non-breaking': 0, annotation: 0 },
      changes: [],
      elements: [],
    }
    const other: LibraryClassDto = { ...ORDER, classId: 'example.Other', methodCount: 10 }

    expect(withMemberCounts([item], [other, ORDER])).toEqual([{
      ...item,
      memberCount: 6,
      memberKindCounts: { FIELD: 3, CONSTRUCTOR: 2, METHOD: 1 },
    }])
  })

  // Inventory types remain unchanged even when the class metadata marks them deprecated.
  test.each(
    [
      ['class', 'CLASS'],
      ['interface', 'INTERFACE'],
      ['enum', 'ENUM'],
      ['annotation', 'ANNOTATION'],
      ['record', 'RECORD'],
    ] as const,
  )('maps %s to an unchanged %s type without treating deprecation as a change', (kind, elementType) => {
    expect(toJdiffTypeRow({ ...ORDER, kind })).toEqual({
      className: ORDER.classId,
      elementType: elementType,
      status: 'UNCHANGED',
      changeTypes: [],
      breaking: false,
      modifiers: ORDER.modifiers,
      deprecated: ORDER.deprecated,
    })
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

  // Inventory rows preserve explicit modifiers and deprecation for all element types, including empty and false values.
  test.each<[string, { modifiers: JavaModifier[]; deprecated: boolean }]>([
    ['populated modifiers and deprecation', { modifiers: ['public', 'final'], deprecated: true }],
    ['empty modifiers and no deprecation', { modifiers: [], deprecated: false }],
  ])('preserves %s through inventory rows', (_case, metadata) => {
    const cls = { ...ORDER, ...metadata }
    const method = { ...GET_NAME, ...metadata }
    const constructor = { ...ORDER_CONSTRUCTOR, ...metadata }
    const field = { ...NAME_FIELD, ...metadata }

    expect(toJdiffTypeRow(cls)).toMatchObject(metadata)
    expect(toJdiffMemberRow(method, 'METHOD')).toMatchObject(metadata)
    expect(toJdiffMemberRow(constructor, 'CONSTRUCTOR')).toMatchObject(metadata)
    expect(toJdiffFieldRow(field)).toMatchObject(metadata)
    expect(toClassReportRows({
      ...CURRENT,
      ...metadata,
      methods: [method],
      constructors: [constructor],
      fields: [field],
    })).toMatchObject([metadata, metadata, metadata, metadata])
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

  // Reports and diffs preserve the same explicit hierarchy and type metadata in their inventory rows.
  test('preserves hierarchy and type metadata in report and diff inventories', () => {
    const details: LibraryClassDetailsDto = {
      ...CURRENT,
      modifiers: ['public', 'abstract'],
      deprecated: false,
      superclass: { qualifiedName: 'example.Outer.Base', classId: 'example.Outer$Base' },
      interfaces: [{ qualifiedName: 'java.io.Serializable' }],
      methods: [],
    }

    for (const rows of [toClassReportRows(details), toDiffRows(details, [])]) {
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({
        className: ORDER.classId,
        modifiers: ['public', 'abstract'],
        deprecated: false,
        superclass: 'example.Outer$Base',
        interfaces: ['java.io.Serializable'],
      })
    }
  })

  // Reports emit fields, constructors, and methods in inventory order with their own element types.
  test('takes fields, constructors, and methods from their own arrays of the class details', () => {
    const details: LibraryClassDetailsDto = {
      ...CURRENT,
      constructors: [ORDER_CONSTRUCTOR],
      fields: [NAME_FIELD],
    }

    expect(toClassReportRows(details)).toEqual([
      toJdiffTypeRow(CURRENT),
      {
        className: ORDER.classId,
        elementType: 'FIELD',
        member: 'java.lang.String name',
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
      toJdiffMemberRow(GET_NAME, 'METHOD'),
    ])
    expect(toJdiffMemberRow(ORDER_CONSTRUCTOR, 'CONSTRUCTOR')).toMatchObject({
      elementType: 'CONSTRUCTOR',
      member: 'Order(java.lang.String)',
    })
  })

  test('builds a single type and its members in the diff inventory', () => {
    expect(toDiffRows(CURRENT, [])).toEqual([
      toJdiffTypeRow(CURRENT),
      toJdiffMemberRow(GET_NAME, 'METHOD'),
    ])
    expect(toDiffRows(undefined, [])).toEqual([])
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

  // Local member references are deduplicated; external references add no local type references or stub rows.
  test('collects distinct local member references without adding stub rows', () => {
    const other: LibrarySignatureTypeRefDto = {
      start: 0,
      end: 13,
      qualifiedName: 'example.Other',
      classId: 'example.Other',
    }
    const details: LibraryClassDetailsDto = {
      ...CURRENT,
      methods: [
        { ...GET_NAME, typeRefs: [{ start: 0, end: 16, qualifiedName: 'java.lang.String' }] },
        { ...GET_NAME, signature: 'example.Other getOther()', typeRefs: [other] },
      ],
      constructors: [{
        ...ORDER_CONSTRUCTOR,
        signature: 'Order(example.Other, example.Builder)',
        typeRefs: [
          { ...other, start: 6, end: 19 },
          { start: 21, end: 36, qualifiedName: 'example.Builder', classId: 'example.Builder' },
        ],
      }],
      fields: [{
        ...NAME_FIELD,
        signature: 'example.Options<example.Other> options',
        typeRefs: [
          { start: 0, end: 15, qualifiedName: 'example.Options', classId: 'example.Options' },
          { ...other, start: 16, end: 29 },
        ],
      }],
    }

    expect(toClassReportRows(details)).toEqual([
      toJdiffTypeRow(CURRENT),
      {
        className: ORDER.classId,
        elementType: 'FIELD',
        member: details.fields[0].signature,
        name: details.fields[0].name,
        type: details.fields[0].type,
        enumConstant: details.fields[0].enumConstant,
        modifiers: NAME_FIELD.modifiers,
        deprecated: NAME_FIELD.deprecated,
        status: 'UNCHANGED',
        changeTypes: [],
        breaking: false,
      },
      toJdiffMemberRow(details.constructors[0], 'CONSTRUCTOR'),
      ...details.methods.map(method => toJdiffMemberRow(method, 'METHOD')),
    ])
    expect(toClassTypeRefs(details)).toStrictEqual([
      { qualifiedName: 'example.Other', className: 'example.Other' },
      { qualifiedName: 'example.Builder', className: 'example.Builder' },
      { qualifiedName: 'example.Options', className: 'example.Options' },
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

  // A generated simple name beginning with a dollar sign has no enclosing class.
  test('adds no enclosing class for a generated class whose name starts with $', () => {
    const details: LibraryClassDetailsDto = {
      ...CURRENT,
      classId: 'example.$AutoValue_Order',
      qualifiedName: 'example.$AutoValue_Order',
      methods: [],
    }

    expect(toClassReportRows(details)).toEqual([toJdiffTypeRow(details)])
    expect(toClassTypeRefs(details)).toEqual([])
  })

  // Self-references preserve enum inventory rows and constants without adding a redundant type reference.
  test('keeps an enum type and its constant fields when their signatures reference the enum itself', () => {
    const selfRef: LibrarySignatureTypeRefDto = {
      start: 0,
      end: 14,
      qualifiedName: 'example.Status',
      classId: 'example.Status',
    }
    const details: LibraryClassDetailsDto = {
      ...CURRENT,
      classId: 'example.Status',
      qualifiedName: 'example.Status',
      kind: 'enum',
      methods: [{
        ...GET_NAME,
        classId: 'example.Status',
        methodId: 'values()',
        name: 'values',
        signature: 'example.Status[] values()',
        typeRefs: [selfRef],
      }],
      fields: ['OPEN', 'CLOSED'].map(name => ({
        classId: 'example.Status',
        name: name,
        type: 'example.Status',
        signature: `example.Status ${name}`,
        modifiers: ['public', 'static', 'final'],
        deprecated: false,
        enumConstant: true,
        typeRefs: [selfRef],
      })),
    }

    expect(toClassReportRows(details)).toEqual([
      toJdiffTypeRow(details),
      ...details.fields.map(field => ({
        className: details.classId,
        elementType: 'FIELD',
        member: field.signature,
        name: field.name,
        type: field.type,
        enumConstant: field.enumConstant,
        modifiers: field.modifiers,
        deprecated: field.deprecated,
        status: 'UNCHANGED',
        changeTypes: [],
        breaking: false,
      })),
      toJdiffMemberRow(details.methods[0], 'METHOD'),
    ])
    expect(toClassTypeRefs(details)).toEqual([])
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
    ])
    expect(toClassReportRows(details).filter(row => row.className === nested.classId)).toHaveLength(1)
    expect(toDiffRows(details, []).some(row => row.className === nested.classId)).toBe(false)
  })

  // Each local kind maps to its viewer type kind, and a later reference with no kind preserves the known kind.
  test.each(
    [
      ['class', 'CLASS'],
      ['interface', 'INTERFACE'],
      ['enum', 'ENUM'],
      ['annotation', 'ANNOTATION'],
      ['record', 'RECORD'],
    ] as const,
  )('maps %s references to %s without downgrading known kinds', (kind, typeKind) => {
    expect(toClassTypeRefs({
      ...CURRENT,
      superclass: { qualifiedName: 'example.Local', classId: 'example.Local', kind: kind },
      interfaces: [{ qualifiedName: 'example.Local', classId: 'example.Local' }],
    })).toStrictEqual([{ qualifiedName: 'example.Local', className: 'example.Local', typeKind: typeKind }])
  })

  test('returns no rows or references without class details', () => {
    expect(toClassReportRows(null)).toEqual([])
    expect(toClassTypeRefs(null)).toEqual([])
  })

  // A changed return type still matches the existing method when methodId is absent.
  test('matches a changed method by signature after its return type changes', () => {
    expect(toDiffRows(CURRENT, [{ ...RETURN_TYPE_CHANGE, methodId: undefined, kind: 'interface' }])).toEqual([
      toJdiffTypeRow(CURRENT),
      { ...toJdiffMemberRow(GET_NAME, 'METHOD'), ...toJdiffChangeRow(RETURN_TYPE_CHANGE) },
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
      methodId: undefined,
      details: { elementType: 'CONSTRUCTOR', member: ORDER_CONSTRUCTOR.signature },
    }
    const typeChange: LibraryChangeDto = {
      ...RETURN_TYPE_CHANGE,
      methodId: undefined,
      details: { elementType: 'CLASS', changeTypes: ['CLASS_NOW_ABSTRACT'] },
    }

    expect(toDiffRows({ ...CURRENT, constructors: [ORDER_CONSTRUCTOR] }, [constructorChange, typeChange])).toEqual([
      { ...toJdiffTypeRow(CURRENT), ...toJdiffChangeRow(typeChange) },
      { ...toJdiffMemberRow(ORDER_CONSTRUCTOR, 'CONSTRUCTOR'), ...toJdiffChangeRow(constructorChange) },
      toJdiffMemberRow(GET_NAME, 'METHOD'),
    ])
  })

  // A matching field change replaces its inventory row rather than adding a duplicate.
  test('replaces a current field with its change row', () => {
    const fieldChange: LibraryChangeDto = {
      ...RETURN_TYPE_CHANGE,
      methodId: undefined,
      details: { elementType: 'FIELD', member: NAME_FIELD.signature, status: 'MODIFIED' },
    }

    expect(toDiffRows({ ...CURRENT, fields: [NAME_FIELD] }, [fieldChange])).toEqual([
      toJdiffTypeRow(CURRENT),
      { ...toJdiffFieldRow(NAME_FIELD), ...toJdiffChangeRow(fieldChange) },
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

  // New and modified member rows inherit modifiers and deprecation from the matching inventory entries.
  test.each(['MODIFIED', 'NEW'])('preserves method and constructor inventory metadata for %s', status => {
    const current = { ...CURRENT, constructors: [{ ...ORDER_CONSTRUCTOR, deprecated: true }] }
    const changes: LibraryChangeDto[] = [
      { ...RETURN_TYPE_CHANGE, details: { ...RETURN_TYPE_CHANGE.details, status: status } },
      {
        ...RETURN_TYPE_CHANGE,
        details: { elementType: 'CONSTRUCTOR', member: ORDER_CONSTRUCTOR.signature, status: status },
      },
    ]

    expect(toDiffRows(current, changes)).toStrictEqual([
      toJdiffTypeRow(current),
      { ...toJdiffMemberRow(current.constructors[0], 'CONSTRUCTOR'), ...toJdiffChangeRow(changes[1]) },
      { ...toJdiffMemberRow(GET_NAME, 'METHOD'), ...toJdiffChangeRow(changes[0]) },
    ])
  })

  // Field changes preserve structured inventory metadata, including the explicit flag for enum alias fields.
  test.each(['MODIFIED', 'NEW'])('preserves structured field metadata and enum aliases for %s', status => {
    const classId = 'example.Status'
    const alias: LibraryFieldDto = {
      ...NAME_FIELD,
      classId: classId,
      name: 'DEFAULT',
      type: classId,
      signature: `${classId} DEFAULT`,
      enumConstant: false,
    }
    const current: LibraryClassDetailsDto = {
      ...CURRENT,
      classId: classId,
      kind: 'enum',
      methods: [],
      fields: [alias, { ...NAME_FIELD, classId: classId }],
    }
    const changes = current.fields.map(field => ({
      ...RETURN_TYPE_CHANGE,
      classId: classId,
      details: { elementType: 'FIELD', member: field.signature, status: status },
    }))

    expect(toDiffRows(current, changes)).toStrictEqual([
      toJdiffTypeRow(current),
      ...current.fields.map((field, index) => ({ ...toJdiffFieldRow(field), ...toJdiffChangeRow(changes[index]) })),
    ])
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

  // A later matching field change uses the original inventory metadata rather than an earlier change row.
  test.each(['MODIFIED', 'REMOVED'])(
    'recovers inventory metadata after a %s field change with a different member',
    status => {
      const first: LibraryChangeDto = {
        ...RETURN_TYPE_CHANGE,
        details: { elementType: 'FIELD', member: 'int name', status: status, modifiers: [], deprecated: false },
      }
      const second: LibraryChangeDto = {
        ...RETURN_TYPE_CHANGE,
        details: { elementType: 'FIELD', member: NAME_FIELD.signature, status: 'MODIFIED' },
      }

      expect(toDiffRows({ ...CURRENT, fields: [NAME_FIELD] }, [first, second])).toStrictEqual([
        toJdiffTypeRow(CURRENT),
        { ...toJdiffFieldRow(NAME_FIELD), ...toJdiffChangeRow(second) },
        toJdiffMemberRow(GET_NAME, 'METHOD'),
      ])
    },
  )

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
      details: { elementType: 'CLASS', status: 'MODIFIED', superclass: superclass },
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

  // Record inventory determines the type row even when a class change omits its kind.
  test.each([
    ['explicit', 'record'],
    ['missing', undefined],
  ] as const)('preserves the inventory record type when the change kind is %s', (_case, kind) => {
    const current: LibraryClassDetailsDto = { ...CURRENT, kind: 'record' }
    const change: LibraryChangeDto = {
      ...RETURN_TYPE_CHANGE,
      kind: kind,
      methodId: undefined,
      details: { elementType: 'CLASS', status: 'MODIFIED' },
    }

    expect(toDiffRows(current, [change])[0]).toMatchObject({ elementType: 'RECORD', status: 'MODIFIED' })
  })

  test('preserves a method change on a record', () => {
    expect(toJdiffChangeRow({ ...RETURN_TYPE_CHANGE, kind: 'record' })).toMatchObject({
      elementType: 'METHOD',
      member: RETURN_TYPE_CHANGE.details.member,
    })
  })

  // Removed types can be reconstructed from change rows without current class details.
  test.each([
    ['interface', 'INTERFACE'],
    ['record', 'RECORD'],
  ])('builds a removed %s from change rows alone', (kind, elementType) => {
    const removed: LibraryChangeDto = {
      ...RETURN_TYPE_CHANGE,
      kind: kind,
      methodId: undefined,
      changeType: 'removed',
      details: { elementType: 'CLASS', status: 'REMOVED' },
    }

    expect(toDiffRows(undefined, [removed])).toEqual([{
      ...toJdiffChangeRow(removed),
      elementType: elementType,
      status: 'REMOVED',
    }])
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

  // Documents omit empty type references and retain nonempty references alongside the artifact rows.
  test('wraps rows with optional non-empty type references', () => {
    const rows = toClassReportRows(CURRENT)

    expect(toJavaApiDocument(rows)).toEqual({ artifacts: [{ changes: rows }] })
    expect(toJavaApiDocument(rows, [])).toStrictEqual({ artifacts: [{ changes: rows }] })
    const typeRefs = [{ qualifiedName: 'example.Other', className: 'example.Other' }]
    expect(toJavaApiDocument(rows, typeRefs)).toStrictEqual({ artifacts: [{ changes: rows }], typeRefs: typeRefs })
  })
})
