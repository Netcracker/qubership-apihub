import { JavaApiChangesClassListBuilder, type JavaApiClassListItem } from '@netcracker/qubership-apihub-api-doc-viewer'

import type { LibraryChangeDto, LibraryChangesDto } from '@portal/entities/libraries'
import { buildLibraryChanges } from './useLibraryChanges'

// The viewer is ESM-only in this Jest suite; test the page boundary logic independently of its builder.
jest.mock('@netcracker/qubership-apihub-api-doc-viewer', () => ({
  JavaApiChangesClassListBuilder: jest.fn(),
}))

const build = jest.fn<JavaApiClassListItem[], []>()

beforeEach(() => {
  build.mockReset()
  jest.mocked(JavaApiChangesClassListBuilder).mockReset()
  jest.mocked(JavaApiChangesClassListBuilder).mockImplementation(() => ({ build }))
})

describe('buildLibraryChanges', () => {
  test.each([
    [true, ['a.First']],
    [false, ['a.First', 'a.Last']],
  ])('holds back the last class only while more pages remain (%s)', (hasNextPage, expected) => {
    build.mockReturnValue([createClass('a.First'), createClass('a.Last')])
    const result = buildLibraryChanges([
      createPage(createChange('a.First', 'first'), createChange('a.Last', 'last')),
    ], hasNextPage)

    expect(result?.classes.map((javaClass: JavaApiClassListItem) => javaClass.className)).toEqual(expected)
  })

  test('shows a class split across pages once with all its rows when the next class arrives', () => {
    const firstPage = createPage(createChange('a.First', 'first'), createChange('a.Split', 'first'))
    const secondPage = createPage(createChange('a.Split', 'second'), createChange('a.Last', 'last'))
    const firstClass = createClass('a.First')
    const splitClass = createClass('a.Split')
    build.mockReturnValue([firstClass, splitClass])

    expect(
      buildLibraryChanges([firstPage], true)?.classes.map(
        (javaClass: JavaApiClassListItem) => javaClass.className,
      ),
    ).toEqual(['a.First'])
    build.mockReturnValue([firstClass, splitClass, createClass('a.Last')])
    const result = buildLibraryChanges([firstPage, secondPage], true)

    expect(result?.classes).toEqual([firstClass, splitClass])
    expect(JavaApiChangesClassListBuilder).toHaveBeenLastCalledWith({
      changes: [...firstPage.changes, ...secondPage.changes],
    })
  })

  test('keeps classes in first-row order rather than alphabetical order', () => {
    build.mockReturnValue([createClass('a.alpha'), createClass('a.Zeta')])
    const result = buildLibraryChanges([
      createPage(createChange('a.Zeta', 'first'), createChange('a.Zeta', 'second')),
      createPage(createChange('a.alpha', 'first')),
    ], false)

    expect(result?.classes.map((javaClass: JavaApiClassListItem) => javaClass.className)).toEqual(['a.Zeta', 'a.alpha'])
  })

  test('preserves a missing comparison as null', () => {
    expect(buildLibraryChanges([null], false)).toBeNull()
  })
})

function createClass(className: string): JavaApiClassListItem {
  return {
    className: className,
    displayName: className,
    packageName: 'a',
    typeKind: 'CLASS',
    memberCount: 0,
    memberKindCounts: { FIELD: 0, CONSTRUCTOR: 0, METHOD: 0 },
    changeCounts: { breaking: 0, 'non-breaking': 0, annotation: 0 },
    changes: [],
    elements: [],
  }
}

function createChange(classId: string, method: string): LibraryChangeDto {
  return {
    changeId: `${classId}:${method}`,
    classId: classId,
    changeType: 'removed',
    severity: 'breaking',
    details: { elementType: 'METHOD', member: `void ${method}()`, status: 'REMOVED' },
  }
}

function createPage(...changes: LibraryChangeDto[]): LibraryChangesDto {
  return {
    comparison: {
      comparisonId: 'comparison',
      libraryId: 'library',
      version: '2.0',
      previousLibraryId: 'library',
      previousVersion: '1.0',
      changeCounts: { breaking: 0, 'non-breaking': 0, annotation: 0, added: 0, removed: 0, changed: 0, deprecated: 0 },
    },
    changes: changes,
  }
}
