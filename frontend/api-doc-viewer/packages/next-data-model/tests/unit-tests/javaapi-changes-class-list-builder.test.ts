import {
  JavaApiChangeRow,
  JavaApiChangesClassListBuilder,
} from '../../src/building-service/javaapi/changes-class-list/builder'
import { JavaApiClassListBuilder } from '../../src/building-service/javaapi/class-list/builder'
import { javaApiDocument, javaApiElement } from '../helpers/javaapi-fixtures'

describe('Java API class lists from change rows', () => {
  // The row change type supplies the action when status and change codes are missing or empty.
  describe.each(['omitted', 'empty'] as const)('with %s status and change types', fields => {
    // Each row retains its description and severity count, including deprecation changes.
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

    // A modified type without its own change details contributes no class entry.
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

  // Either the element type or the row kind identifies an added record.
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

  // Member rows can supply the owning record kind without creating a type change.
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

  // A nonblank structured field name takes precedence; other values use the signature name.
  it.each([
    ['a structured name', 'structuredName', 'structuredName'],
    ['an empty name', '', 'parsedName'],
    ['a blank name', '   ', 'parsedName'],
    ['a missing name', undefined, 'parsedName'],
  ])('describes a field with %s', (_label, name, expectedName) => {
    const details = { elementType: 'FIELD', member: 'java.lang.String parsedName', name, status: 'NEW' }
    const [item] = new JavaApiChangesClassListBuilder({ changes: [change('example.Order', details)] }).build()

    expect(item.changes).toEqual([{ severity: 'breaking', description: `[Added] field '${expectedName}'` }])
  })

  // Modifier normalization preserves the explicit boolean deprecation value.
  it.each([true, false])('normalizes class modifiers and preserves deprecation set to %s', deprecated => {
    const details = { elementType: 'CLASS', status: 'NEW', deprecated }
    Object.assign(details, { modifiers: ['public', 'invalid', 'final', 'public', null] })
    const [item] = new JavaApiChangesClassListBuilder({ changes: [change('example.Order', details)] }).build()

    expect(item).toMatchObject({ modifiers: ['public', 'final'], deprecated })
  })

  // Empty lists and non-array modifiers yield no modifiers; string deprecation flags default to false.
  it.each([['an empty list', []], ['a string', 'public']])('defaults class metadata for modifiers supplied as %s', (_label, modifiers) => {
    const details = { elementType: 'CLASS', status: 'NEW' }
    Object.assign(details, { modifiers, deprecated: 'true' })
    const [item] = new JavaApiChangesClassListBuilder({ changes: [change('example.Order', details)] }).build()

    expect(item).toMatchObject({ modifiers: [], deprecated: false })
  })

  // Class metadata stays absent when omitted from a type row or supplied only by a member.
  it.each(['CLASS', 'METHOD'])('omits absent class metadata for a %s row', elementType => {
    const details: JavaApiChangeRow['details'] = elementType === 'CLASS'
      ? { elementType, status: 'NEW' }
      : { elementType, member: 'void clear()', modifiers: ['public'], deprecated: true }
    const [item] = new JavaApiChangesClassListBuilder({ changes: [change('example.Order', details)] }).build()

    expect(item).not.toHaveProperty('modifiers')
    expect(item).not.toHaveProperty('deprecated')
  })

  // Rows for one binary class aggregate together; nested classes remain separate sorted entries.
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

  // A later member can supply the type kind when the first row omits it.
  it('takes the class kind from the first member row that supplies it', () => {
    const [item] = new JavaApiChangesClassListBuilder({
      changes: [
        change('example.Type', { elementType: 'METHOD', member: 'void clear()' }),
        change('example.Type', { elementType: 'METHOD', member: 'void run()' }, { kind: 'interface' }),
      ],
    }).build()

    expect(item.typeKind).toBe('INTERFACE')
  })

  // Both input formats produce the same descriptions, type markers, actions, and row counts.
  it.each(['NEW', 'REMOVED'] as const)('matches document descriptions and type actions for status %s', status => {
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

  // Filtering an empty type change preserves classes with member changes.
  it('omits classes with only an empty modified type row and keeps classes with real changes', () => {
    const classes = new JavaApiChangesClassListBuilder({
      changes: [
        change('example.Empty', { elementType: 'CLASS' }, { severity: 'non-breaking' }),
        change('example.Order', { elementType: 'METHOD', member: 'void clear()' }),
      ],
    }).build()

    expect(classes.map(item => item.className)).toEqual(['example.Order'])
  })

  // An added enum member counts once and marks its owning enum as changed.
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

  // An annotation change still counts when the element status remains unchanged.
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
