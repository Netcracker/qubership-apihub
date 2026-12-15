import {
  JavaApiChangeRow,
  JavaApiChangesClassListBuilder,
} from '../../src/building-service/javaapi/changes-class-list/builder'
import { JavaApiClassListBuilder } from '../../src/building-service/javaapi/class-list/builder'
import { javaApiDocument, javaApiElement } from '../helpers/javaapi-fixtures'

describe('JavaApiChangesClassListBuilder', () => {
  describe.each(['omitted', 'empty'] as const)('with %s status and change types', fields => {
    it.each([
      ['added', 'CLASS', undefined, 'added', "[Added] class 'Order'"],
      ['removed', 'CLASS', undefined, 'removed', "[Removed] class 'Order'"],
      ['changed', 'METHOD', 'void clear()', 'changed', "[Changed] method 'clear()'"],
      ['deprecated', 'CLASS', undefined, 'changed', "[Deprecated] class 'Order'"],
    ] as const)('describes a row with change type %s and resolves its action', (changeType, elementType, member, action, description) => {
      const details: JavaApiChangeRow['details'] = {
        elementType,
        member,
        ...(fields === 'empty' ? { status: '', changeTypes: [] } : {}),
      }
      const [item] = new JavaApiChangesClassListBuilder({
        changes: [change('example.Order', details, { changeType, details })],
      }).build()

      expect(item.changeAction).toBe(action)
      expect(item.changeCounts).toEqual({ breaking: 1, 'non-breaking': 0, annotation: 0 })
      expect(item.changes).toEqual([{
        severity: 'breaking',
        description,
        typeChange: member ? undefined : true,
      }])
    })

    it('omits an inherited type change resolved from a changed row', () => {
      const details: JavaApiChangeRow['details'] = {
        elementType: 'CLASS',
        ...(fields === 'empty' ? { status: '', changeTypes: [] } : {}),
      }

      const items = new JavaApiChangesClassListBuilder({
        changes: [change('example.Order', details, { details })],
      }).build()

      expect(items).toEqual([])
    })
  })

  it.each([
    ['RECORD', 'class'],
    ['CLASS', 'record'],
  ])('resolves a record from element type %s and kind %s and describes its addition', (elementType, kind) => {
    const [item] = new JavaApiChangesClassListBuilder({
      changes: [change('example.UserId', { elementType, status: 'NEW' }, {
        kind,
        changeType: 'added',
        severity: 'non-breaking',
      })],
    }).build()

    expect(item.typeKind).toBe('RECORD')
    expect(item.changeAction).toBe('added')
    expect(item.changes).toEqual([{
      severity: 'non-breaking',
      description: '[Added] record \'UserId\'',
      typeChange: true,
    }])
  })

  it('preserves the record kind supplied by a member-only row', () => {
    const [item] = new JavaApiChangesClassListBuilder({
      changes: [change('example.UserId', {
        elementType: 'METHOD',
        member: 'java.lang.String value()',
        status: 'NEW',
      }, { kind: 'record', changeType: 'added', severity: 'non-breaking' })],
    }).build()

    expect(item.typeKind).toBe('RECORD')
    expect(item.changes).toEqual([{ severity: 'non-breaking', description: '[Added] method \'value()\'' }])
  })

  it.each([
    ['structuredName', 'structuredName'],
    ['', 'parsedName'],
    ['   ', 'parsedName'],
    [undefined, 'parsedName'],
  ])('describes a field using structured name %j with signature fallback', (name, expectedName) => {
    const details = { elementType: 'FIELD', member: 'java.lang.String parsedName', name, status: 'NEW' }
    const [item] = new JavaApiChangesClassListBuilder({ changes: [change('example.Order', details)] }).build()

    expect(item.changes).toEqual([{ severity: 'breaking', description: `[Added] field '${expectedName}'` }])
  })

  it.each([true, false])('propagates normalized class modifiers and deprecated %s', deprecated => {
    const details = { elementType: 'CLASS', status: 'NEW', deprecated }
    Object.assign(details, { modifiers: ['public', 'invalid', 'final', 'public', null] })
    const [item] = new JavaApiChangesClassListBuilder({ changes: [change('example.Order', details)] }).build()

    expect(item).toMatchObject({ modifiers: ['public', 'final'], deprecated })
  })

  it.each([[], 'public'])('normalizes invalid or empty class modifiers %j to an empty list', modifiers => {
    const details = { elementType: 'CLASS', status: 'NEW' }
    Object.assign(details, { modifiers, deprecated: 'true' })
    const [item] = new JavaApiChangesClassListBuilder({ changes: [change('example.Order', details)] }).build()

    expect(item).toMatchObject({ modifiers: [], deprecated: false })
  })

  it.each(['CLASS', 'METHOD'])('omits absent class metadata for a %s row', elementType => {
    const details: JavaApiChangeRow['details'] = elementType === 'CLASS'
      ? { elementType, status: 'NEW' }
      : { elementType, member: 'void clear()', modifiers: ['public'], deprecated: true }
    const [item] = new JavaApiChangesClassListBuilder({ changes: [change('example.Order', details)] }).build()

    expect(item).not.toHaveProperty('modifiers')
    expect(item).not.toHaveProperty('deprecated')
  })

  it('groups rows by binary class name, orders types, and counts changed members and severities', () => {
    const classes = new JavaApiChangesClassListBuilder({
      changes: [
        change('example.Order$OrderBuilder', { elementType: 'METHOD', member: 'void clear()' }),
        change('example.Order', { elementType: 'CONSTRUCTOR', member: 'Order(java.lang.String)', status: 'NEW' }, {
          changeType: 'added',
          severity: 'non-breaking',
        }),
        change('example.Order', { elementType: 'INTERFACE', details: 'Superinterface changed' }),
        change('example.Order', { elementType: 'FIELD', member: 'java.lang.String ID' }),
      ],
    }).build()

    expect(classes.map(({ displayName, packageName, typeKind, memberKindCounts, changeCounts, changeAction }) => ({
      displayName,
      packageName,
      typeKind,
      memberKindCounts,
      changeCounts,
      changeAction,
    }))).toEqual([
      {
        displayName: 'Order',
        packageName: 'example',
        typeKind: 'INTERFACE',
        memberKindCounts: { FIELD: 1, CONSTRUCTOR: 1, METHOD: 0 },
        changeCounts: { breaking: 2, 'non-breaking': 1, annotation: 0 },
        changeAction: 'changed',
      },
      {
        displayName: 'Order.OrderBuilder',
        packageName: 'example',
        typeKind: 'CLASS',
        memberKindCounts: { FIELD: 0, CONSTRUCTOR: 0, METHOD: 1 },
        changeCounts: { breaking: 1, 'non-breaking': 0, annotation: 0 },
        changeAction: 'changed',
      },
    ])
  })

  it('takes the class kind from the first member row that supplies it', () => {
    const [item] = new JavaApiChangesClassListBuilder({
      changes: [
        change('example.Type', { elementType: 'METHOD', member: 'void clear()' }),
        change('example.Type', { elementType: 'METHOD', member: 'void run()' }, { kind: 'interface' }),
      ],
    }).build()

    expect(item.typeKind).toBe('INTERFACE')
  })

  it.each(['NEW', 'REMOVED'] as const)('matches jdiff descriptions and type actions for %s', status => {
    const elements = [
      javaApiElement('example.Order', { status, elementType: 'CONSTRUCTOR', member: 'Order(java.lang.String)' }),
      javaApiElement('example.Order', { status }),
      javaApiElement('example.Order', { status, elementType: 'FIELD', member: 'java.lang.String ID' }),
      javaApiElement('example.Order', {
        status,
        elementType: 'METHOD',
        member: 'void setTagIds(java.util.List)',
        changeTypes: ['METHOD_REMOVED_IN_SUPERCLASS', 'METHOD_RETURN_TYPE_CHANGED'],
      }),
    ]
    const [expected] = new JavaApiClassListBuilder({ source: javaApiDocument(...elements) }).build()
    const [actual] = new JavaApiChangesClassListBuilder({
      changes: elements.map(element =>
        change(
          element.className,
          element,
          { severity: 'non-breaking', changeType: status === 'NEW' ? 'added' : 'removed' },
        )
      ),
    }).build()
    expect(actual.changes).toEqual(expected.changes)
    expect(actual.changes[0]).toMatchObject({ typeChange: true })
    actual.changes.slice(1).forEach(entry => expect(entry).not.toHaveProperty('typeChange', true))
    expect(actual.changeAction).toBe(expected.changeAction)
    expect(actual.changeCounts['non-breaking']).toBe(4)
  })

  it('omits classes with only an empty modified type row and keeps classes with real changes', () => {
    const classes = new JavaApiChangesClassListBuilder({
      changes: [
        change('example.Empty', { elementType: 'CLASS' }, { severity: 'non-breaking' }),
        change('example.Order', { elementType: 'METHOD', member: 'void clear()' }),
      ],
    }).build()

    expect(classes.map(item => item.className)).toEqual(['example.Order'])
  })

  it('skips inherited enum changes and derives the action from members', () => {
    const [item] = new JavaApiChangesClassListBuilder({
      changes: [
        change('example.Predicate', { elementType: 'ENUM' }, { severity: 'non-breaking' }),
        change('example.Predicate', {
          elementType: 'FIELD',
          member: 'example.Predicate LETTER',
          status: 'NEW',
        }, { severity: 'non-breaking', changeType: 'added' }),
      ],
    }).build()

    expect(item.typeKind).toBe('ENUM')
    expect(item.changeCounts).toEqual({ breaking: 0, 'non-breaking': 1, annotation: 0 })
    expect(item.changes).toEqual([{ severity: 'non-breaking', description: '[Added] field \'LETTER\'' }])
    expect(item.changeAction).toBe('changed')
  })

  it('keeps annotation changes even when the element status is unchanged', () => {
    const [item] = new JavaApiChangesClassListBuilder({
      changes: [change('example.Order', {
        elementType: 'METHOD',
        member: 'void clear()',
        status: 'UNCHANGED',
        changeTypes: ['ANNOTATION_DEPRECATED_ADDED'],
      }, { severity: 'annotation', changeType: 'deprecated' })],
    }).build()
    expect(item.changeCounts).toEqual({ breaking: 0, 'non-breaking': 0, annotation: 1 })
    expect(item.memberKindCounts.METHOD).toBe(1)
    expect(item.changeAction).toBe('changed')
    expect(item.changes).toEqual([{ severity: 'annotation', description: '[Deprecated] method \'clear()\'' }])
  })
})

function change(
  classId: string,
  details: JavaApiChangeRow['details'],
  overrides: Partial<JavaApiChangeRow> = {},
): JavaApiChangeRow {
  return {
    changeId: `${classId}:${details.member ?? ''}`,
    classId,
    changeType: 'changed',
    severity: 'breaking',
    description: 'Raw backend text must not be displayed',
    details: { status: 'MODIFIED', ...details },
    ...overrides,
  }
}
