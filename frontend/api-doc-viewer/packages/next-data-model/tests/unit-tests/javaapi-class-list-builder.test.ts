import { JavaApiClassListBuilder } from '../../src/building-service/javaapi/class-list/builder'
import { createBuildingServiceLogger } from '../../src/loggers'
import { javaApiDocument, javaApiElement, loadJavaApiSample } from '../helpers/javaapi-fixtures'

describe('Java API class lists from documents', () => {
  // Invalid class names and unsupported members contribute no entries or member counts.
  it('rejects blank class names and counts only supported string members', () => {
    const classes = new JavaApiClassListBuilder({
      source: javaApiDocument(
        javaApiElement(''),
        javaApiElement('   '),
        javaApiElement('example.Type'),
        javaApiElement('example.Type', { elementType: 'FIELD', member: 'int count' }),
        javaApiElement('example.Type', { elementType: 'CONSTRUCTOR', member: 'Type()' }),
        javaApiElement('example.Type', { elementType: 'METHOD', member: 'void clear()' }),
        javaApiElement('example.Type', { elementType: 'UNKNOWN', member: 'unsupported' }),
        { ...javaApiElement('example.Type', { elementType: 'METHOD' }), member: 42 },
      ),
    }).build()

    expect(classes).toHaveLength(1)
    expect(classes[0]).toMatchObject({
      className: 'example.Type',
      memberCount: 3,
      memberKindCounts: { FIELD: 1, CONSTRUCTOR: 1, METHOD: 1 },
    })
  })

  // Only valid change codes contribute to the derived severity and counts.
  it('filters invalid change codes and derives severity when explicit severity is invalid', () => {
    const [item] = new JavaApiClassListBuilder({
      source: javaApiDocument({
        ...javaApiElement('example.Type', { status: 'MODIFIED' }),
        changeTypes: [null, 42, 'ANNOTATION_ADDED'],
        severity: 'invalid',
      }),
    }).build()

    expect(item.compatibility).toMatchObject({ changeTypes: ['ANNOTATION_ADDED'], severity: 'annotation' })
    expect(item.changeCounts).toEqual({ breaking: 0, 'non-breaking': 0, annotation: 1 })
  })

  it('preserves a record list item and describes its addition as a record', () => {
    const [item] = new JavaApiClassListBuilder({
      source: javaApiDocument(javaApiElement('example.UserId', { elementType: 'RECORD', status: 'NEW' })),
    }).build()

    expect(item.typeKind).toBe('RECORD')
    expect(item.changes).toEqual([{
      severity: 'non-breaking',
      description: "[Added] record 'UserId'",
      typeChange: true,
    }])
  })

  // Valid structured names override the signature; blank, missing, or invalid names use the parsed name.
  it.each([
    ['a structured name', 'explicitName', 'explicitName'],
    ['an empty name', '', 'parsedName'],
    ['a blank name', '   ', 'parsedName'],
    ['a missing name', undefined, 'parsedName'],
    ['a numeric name', 42, 'parsedName'],
    ['a null name', null, 'parsedName'],
    ['an object name', {}, 'parsedName'],
  ])('describes a changed field with %s', (_label, name, expectedName) => {
    const classes = new JavaApiClassListBuilder({
      source: javaApiDocument(javaApiElement('com.example.Fields', {
        elementType: 'FIELD',
        member: 'int parsedName',
        name,
        status: 'REMOVED',
        breaking: true,
      })),
    }).build()

    expect(classes[0].changes).toEqual([
      { severity: 'breaking', description: `[Removed] field '${expectedName}'` },
    ])
  })

  // Member metadata stays on members; deprecation alone creates no change on an unchanged row.
  it('uses only type metadata and keeps unchanged deprecated rows out of change counts', () => {
    const classes = new JavaApiClassListBuilder({
      source: javaApiDocument(
        javaApiElement('example.Type', { modifiers: ['public', 'abstract', 'public', 'unknown'], deprecated: true }),
        javaApiElement('example.Type', {
          elementType: 'METHOD',
          member: 'void clear()',
          modifiers: ['protected'],
          deprecated: true,
        }),
        javaApiElement('example.MembersOnly', {
          elementType: 'METHOD',
          member: 'void clear()',
          modifiers: ['public', 'static'],
          deprecated: true,
        }),
        javaApiElement('example.Legacy'),
      ),
    }).build()

    expect(classes.find(item => item.className === 'example.Type')).toMatchObject({
      modifiers: ['public', 'abstract'],
      deprecated: true,
    })
    for (const className of ['example.MembersOnly', 'example.Legacy']) {
      expect(classes.find(item => item.className === className)).toMatchObject({ modifiers: [], deprecated: false })
    }
    for (const item of classes) {
      expect(item.changeCounts).toEqual({ breaking: 0, 'non-breaking': 0, annotation: 0 })
      expect(item.compatibility?.severity).toBeUndefined()
      expect(item.changeAction).toBeUndefined()
      expect(item.changes).toEqual([])
    }
  })

  // Binary nested names become display names while package ordering and type kinds remain intact.
  it('orders types by package then display name and preserves nested class names and kinds', () => {
    const classes = new JavaApiClassListBuilder({
      source: javaApiDocument(
        javaApiElement('z.Alpha'),
        javaApiElement('a.Zulu', { elementType: 'ENUM' }),
        javaApiElement('a.Outer$Inner', { elementType: 'INTERFACE' }),
        javaApiElement('a.Annotation', { elementType: 'ANNOTATION' }),
        javaApiElement('a.$Generated$Types'),
      ),
    }).build()

    expect(classes.map(({ className, displayName, packageName, typeKind }) => ({
      className,
      displayName,
      packageName,
      typeKind,
    }))).toEqual([
      { className: 'a.$Generated$Types', displayName: '$Generated.Types', packageName: 'a', typeKind: 'CLASS' },
      { className: 'a.Annotation', displayName: 'Annotation', packageName: 'a', typeKind: 'ANNOTATION' },
      { className: 'a.Outer$Inner', displayName: 'Outer.Inner', packageName: 'a', typeKind: 'INTERFACE' },
      { className: 'a.Zulu', displayName: 'Zulu', packageName: 'a', typeKind: 'ENUM' },
      { className: 'z.Alpha', displayName: 'Alpha', packageName: 'z', typeKind: 'CLASS' },
    ])
  })

  // The report sample includes nested types and several member kinds, all with zero changes.
  it('counts the report members by kind without reporting changes', () => {
    const classes = new JavaApiClassListBuilder({ source: loadJavaApiSample('api-report') }).build()

    expect(classes).toHaveLength(7)
    expect(classes.find(item => item.displayName === 'BulkImportClient')).toMatchObject({
      memberCount: 4,
      memberKindCounts: { FIELD: 1, CONSTRUCTOR: 0, METHOD: 3 },
    })
    expect(classes.find(item => item.displayName === 'BulkImportClient.ImportSummary')).toMatchObject({
      memberCount: 0,
      memberKindCounts: { FIELD: 0, CONSTRUCTOR: 0, METHOD: 0 },
    })
    expect(classes.find(item => item.displayName === 'KeyValueClient')).toMatchObject({
      memberCount: 8,
      memberKindCounts: { FIELD: 3, CONSTRUCTOR: 1, METHOD: 4 },
    })
    expect(classes.find(item => item.displayName === 'OrderStatus')).toMatchObject({
      typeKind: 'ENUM',
      memberCount: 5,
      memberKindCounts: { FIELD: 3, CONSTRUCTOR: 0, METHOD: 2 },
    })
    expect(classes.find(item => item.displayName === 'OrderRepository')).toMatchObject({
      typeKind: 'INTERFACE',
      memberCount: 4,
      memberKindCounts: { FIELD: 0, CONSTRUCTOR: 0, METHOD: 4 },
    })
    expect(classes.find(item => item.displayName === 'Order')).toMatchObject({
      memberCount: 7,
      memberKindCounts: { FIELD: 0, CONSTRUCTOR: 2, METHOD: 5 },
    })
    expect(classes.find(item => item.displayName === 'Order.OrderBuilder')).toMatchObject({
      memberCount: 4,
      memberKindCounts: { FIELD: 0, CONSTRUCTOR: 0, METHOD: 4 },
    })
    expect(classes.every(item =>
      item.changeAction === undefined && item.changes.length === 0
      && Object.values(item.changeCounts).every(count => count === 0)
    )).toBe(true)
  })

  // Each changed element counts once, even when it has multiple change codes.
  it('counts changed rows rather than change-type labels in the diff sample', () => {
    const classes = new JavaApiClassListBuilder({ source: loadJavaApiSample('api-diff') }).build()

    expect(classes.map(({ displayName, typeKind, memberKindCounts, changeCounts, changeAction }) => ({
      displayName,
      typeKind,
      memberKindCounts,
      changeCounts,
      changeAction,
    }))).toEqual([
      {
        displayName: 'BulkImportClient',
        typeKind: 'CLASS',
        memberKindCounts: { FIELD: 1, CONSTRUCTOR: 0, METHOD: 3 },
        changeCounts: { breaking: 0, 'non-breaking': 1, annotation: 0 },
        changeAction: 'changed',
      },
      {
        displayName: 'BulkImportClient.ImportSummary',
        typeKind: 'CLASS',
        memberKindCounts: { FIELD: 0, CONSTRUCTOR: 0, METHOD: 0 },
        changeCounts: { breaking: 0, 'non-breaking': 0, annotation: 0 },
        changeAction: undefined,
      },
      {
        displayName: 'Order',
        typeKind: 'CLASS',
        memberKindCounts: { FIELD: 0, CONSTRUCTOR: 2, METHOD: 2 },
        changeCounts: { breaking: 3, 'non-breaking': 1, annotation: 0 },
        changeAction: 'changed',
      },
      {
        displayName: 'Order.OrderBuilder',
        typeKind: 'CLASS',
        memberKindCounts: { FIELD: 0, CONSTRUCTOR: 0, METHOD: 1 },
        changeCounts: { breaking: 1, 'non-breaking': 0, annotation: 0 },
        changeAction: 'changed',
      },
    ])

    expect(classes.find(item => item.displayName === 'Order')?.changes).toEqual([
      {
        severity: 'breaking',
        description: '[Removed] constructor \'Order(String, Long, Boolean, List)\'',
      },
      {
        severity: 'non-breaking',
        description: '[Added] constructor \'Order(String, Long, Boolean)\'',
      },
      { severity: 'breaking', description: '[Removed] method \'getTagIds()\'' },
      { severity: 'breaking', description: '[Removed] method \'setTagIds(List)\'' },
    ])
  })

  // The breaking verdict determines severity even when only source compatibility is lost.
  it.each(
    [
      ['binary and source incompatibility', true, false, false, 'breaking'],
      ['source incompatibility only', true, true, false, 'breaking'],
      ['binary and source compatibility', false, true, true, 'non-breaking'],
    ] as const,
  )('derives severity for %s', (_label, breaking, binaryCompatible, sourceCompatible, severity) => {
    const [item] = new JavaApiClassListBuilder({
      source: javaApiDocument(javaApiElement('example.Type', {
        status: 'MODIFIED',
        changeTypes: ['CLASS_NOW_ABSTRACT'],
        binaryCompatible,
        sourceCompatible,
        breaking,
      })),
    }).build()

    expect(item.compatibility?.severity).toBe(severity)
    expect(item.changeCounts).toEqual({ breaking: 0, 'non-breaking': 0, annotation: 0, [severity]: 1 })
    expect(item.changes).toEqual([expect.objectContaining({ severity })])
  })

  // Breaking changes override annotation severity; unchanged rows with codes still count as changes.
  it.each(
    [
      ['breaking deprecation', 'MODIFIED', ['ANNOTATION_DEPRECATED_ADDED'], true, 'breaking', 'changed'],
      ['annotation changes only', 'MODIFIED', ['ANNOTATION_ADDED', 'ANNOTATION_REMOVED'], false, 'annotation', 'changed'],
      ['deprecation on an unchanged type', 'UNCHANGED', ['ANNOTATION_DEPRECATED_ADDED'], false, 'annotation', 'changed'],
      ['a method change on an unchanged type', 'UNCHANGED', ['METHOD_RETURN_TYPE_CHANGED'], false, 'non-breaking', 'changed'],
      ['annotations mixed with a type change', 'MODIFIED', ['ANNOTATION_ADDED', 'CLASS_NOW_ABSTRACT'], false, 'non-breaking', 'changed'],
      ['an added type', 'NEW', [], false, 'non-breaking', 'added'],
      ['an unchanged type without codes', 'UNCHANGED', [], false, undefined, undefined],
    ] as const,
  )('classifies %s and counts its changes', (_label, status, changeTypes, breaking, severity, action) => {
    const [item] = new JavaApiClassListBuilder({
      source: javaApiDocument(javaApiElement('example.Type', { status, changeTypes: [...changeTypes], breaking })),
    }).build()

    expect(item.compatibility?.severity).toBe(severity)
    const expectedCounts = { breaking: 0, 'non-breaking': 0, annotation: 0 }
    if (severity) {
      expectedCounts[severity] = 1
    }
    expect(item.changeCounts).toEqual(expectedCounts)
    expect(item.changeAction).toBe(action)
    expect(item.changes).toEqual(severity ? expect.arrayContaining([expect.objectContaining({ severity })]) : [])
    expect(item.changes.every(change => change.severity === severity)).toBe(true)
  })

  // Descriptions use the element kind and identify methods inherited from a superclass.
  it.each([
    ['a removed interface', 'INTERFACE', undefined, 'CLASS_REMOVED', '[Removed] interface \'Type\''],
    ['a method removed from a superclass', 'METHOD', 'void clear()', 'METHOD_REMOVED_IN_SUPERCLASS', '[Removed] method \'clear()\' in superclass'],
  ])('describes %s', (_label, elementType, member, code, description) => {
    const [item] = new JavaApiClassListBuilder({
      source: javaApiDocument(javaApiElement('example.Type', {
        elementType,
        ...(member ? { member } : {}),
        status: 'MODIFIED',
        changeTypes: [code],
        breaking: true,
      })),
    }).build()

    expect(item.changes).toEqual([{
      severity: 'breaking',
      description,
      typeChange: member ? undefined : true,
    }])
  })

  // A type needs its own codes or details to count as changed; compatibility flags alone do not count.
  it('ignores unchanged rows and inherited type changes but counts type details', () => {
    const classes = new JavaApiClassListBuilder({
      source: javaApiDocument(
        javaApiElement('example.Unchanged', { binaryCompatible: false, sourceCompatible: false, breaking: true }),
        javaApiElement('example.Inherited', {
          status: 'MODIFIED',
          binaryCompatible: false,
          sourceCompatible: false,
          breaking: true,
        }),
        javaApiElement('example.Details', { status: 'MODIFIED', details: 'Superclass changed' }),
      ),
    }).build()

    for (const name of ['Unchanged', 'Inherited']) {
      const item = classes.find(item => item.displayName === name)
      expect(item).toMatchObject({ changeCounts: { breaking: 0, 'non-breaking': 0 }, changes: [] })
      expect(item?.compatibility?.severity).toBeUndefined()
    }
    expect(classes.find(item => item.displayName === 'Details')?.changeCounts)
      .toEqual({ breaking: 0, 'non-breaking': 1, annotation: 0 })
  })

  // Type status maps to a class action; unchanged types have no action.
  it.each([
    ['NEW', 'added'],
    ['REMOVED', 'removed'],
    ['MODIFIED', 'changed'],
    ['UNCHANGED', undefined],
  ])('resolves the class action for type status %s', (status, action) => {
    const [item] = new JavaApiClassListBuilder({
      source: javaApiDocument(javaApiElement('example.Type', { status })),
    }).build()

    expect(item.changeAction).toBe(action)
  })

  it('marks a class changed when only a member changes', () => {
    const [item] = new JavaApiClassListBuilder({
      source: javaApiDocument(
        javaApiElement('example.Type'),
        javaApiElement('example.Type', { elementType: 'METHOD', member: 'void added()', status: 'NEW' }),
      ),
    }).build()

    expect(item.changeAction).toBe('changed')
  })

  it('describes an added class when change codes are absent', () => {
    const row: Partial<ReturnType<typeof javaApiElement>> = javaApiElement('example.Type', { status: 'NEW' })
    delete row.changeTypes
    const [item] = new JavaApiClassListBuilder({ source: javaApiDocument(row) }).build()

    expect(item.changes).toEqual([{
      severity: 'non-breaking',
      description: '[Added] class \'Type\'',
      typeChange: true,
    }])
    expect(item.compatibility?.changeTypes).toEqual([])
  })

  // Missing artifacts and rows without class names yield no classes and emit a warning.
  it.each([
    ['missing artifacts', {}],
    ['rows without className', javaApiDocument({ elementType: 'CLASS', status: 'UNCHANGED' })],
  ])('returns no classes and warns for %s', (_name, source) => {
    const logger = { ...createBuildingServiceLogger(), warn: jest.fn() }

    expect(new JavaApiClassListBuilder({ source, logger }).build()).toEqual([])
    expect(logger.warn).toHaveBeenCalledWith(expect.any(String))
  })
})
