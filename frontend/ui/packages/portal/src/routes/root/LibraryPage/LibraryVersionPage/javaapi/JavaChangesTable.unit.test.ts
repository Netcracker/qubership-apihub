import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import type { JavaApiClassListItem } from '@netcracker/qubership-apihub-api-doc-viewer'
import { ExpandableItem } from '@netcracker/qubership-apihub-ui-shared/components/ExpandableItem'
import { Placeholder } from '@netcracker/qubership-apihub-ui-shared/components/Placeholder'
import { ChangesSubTable } from '@netcracker/qubership-apihub-ui-shared/widgets/ChangesViewWidget/components/ChangesSubTable'

import { useLibraryClassChanges } from '../useLibraryJavaClass'
import { JavaChangesTable } from './JavaChangesTable'

jest.mock('../useLibraryJavaClass', () => ({ useLibraryClassChanges: jest.fn() }))
jest.mock('@tanstack/react-table', () => ({
  ...jest.requireActual('@tanstack/react-table'),
  useReactTable: (options: object) =>
    jest.requireActual('@tanstack/react-table').useReactTable({
      ...options,
      state: { expanded: mockExpanded },
    }),
}))

let mockExpanded = {}

jest.mock('@netcracker/qubership-apihub-api-doc-viewer', () => ({
  JavaApiChangesClassListBuilder: class {
    build(): Pick<JavaApiClassListItem, 'className' | 'changes'>[] {
      return [{
        className: 'example.Order',
        changes: [
          { severity: 'breaking', description: 'Removed method', typeChange: undefined },
        ],
      }]
    }
  },
  JavaApiChangeActions: { ADDED: 'added', REMOVED: 'removed', CHANGED: 'changed' },
}))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/Placeholder', () => ({
  CONTENT_PLACEHOLDER_AREA: 'content',
  Placeholder: jest.fn(() => null),
}))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/Changes', () => ({ Changes: () => null }))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/ColumnDelimiter', () => ({ ColumnDelimiter: () => null }))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/CustomTableHeadCell', () => ({
  CustomTableHeadCell: () => null,
}))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/ExpandableItem', () => ({ ExpandableItem: jest.fn(() => null) }))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/TextWithOverflowTooltip', () => ({
  TextWithOverflowTooltip: () => null,
}))
jest.mock('@netcracker/qubership-apihub-ui-shared/hooks/common/useIntersectionObserver', () => ({
  useIntersectionObserver: () => undefined,
}))
jest.mock('@netcracker/qubership-apihub-ui-shared/hooks/common/useResizeObserver', () => ({
  useResizeObserver: () => undefined,
}))
jest.mock('@netcracker/qubership-apihub-ui-shared/hooks/table-resizing/useColumnResizing', () => ({
  DEFAULT_CONTAINER_WIDTH: 1000,
  useColumnsSizing: () => ({}),
}))
jest.mock('@netcracker/qubership-apihub-ui-shared/widgets/ChangesViewWidget/components/ChangesSubTable', () => ({
  ChangesSubTable: jest.fn(() => null),
}))
jest.mock('./JavaClassTitleWithMeta', () => ({ JavaClassTitleWithMeta: () => null }))

beforeEach(() => {
  jest.clearAllMocks()
  mockExpanded = {}
  jest.mocked(Placeholder).mockImplementation(() => null)
  jest.mocked(useLibraryClassChanges).mockReturnValue({ data: undefined, isLoading: true, error: null })
})

describe('Java changes empty state', () => {
  // Empty results show the supplied message or the default; pagination controls placeholder visibility separately.
  test.each([
    ['default', undefined],
    ['custom', 'No changes match your filters.'],
  ] as const)('shows the %s empty message when no changes exist', (_case, emptyMessage) => {
    renderToStaticMarkup(createElement(JavaChangesTable, {
      libraryId: 'library',
      version: '2',
      classes: [],
      prepareLinkFn: () => ({}),
      onLinkClick: jest.fn(),
      emptyMessage: emptyMessage,
    }))
    expect(jest.mocked(Placeholder).mock.calls[0][0]).toMatchObject({
      area: 'content',
      invisible: false,
      message: emptyMessage ?? 'No changes',
    })
  })

  // Loaded classes keep the table visible even when pagination has ended.
  test('keeps populated results visible without another page', () => {
    const javaClass: JavaApiClassListItem = {
      className: 'example.Order',
      displayName: 'Order',
      packageName: 'example',
      typeKind: 'CLASS',
      memberCount: 0,
      memberKindCounts: { FIELD: 0, CONSTRUCTOR: 0, METHOD: 0 },
      changeCounts: { breaking: 0, 'non-breaking': 0, annotation: 0 },
      changes: [],
      elements: [],
    }
    renderToStaticMarkup(createElement(JavaChangesTable, {
      libraryId: 'library',
      version: '2',
      classes: [javaClass],
      prepareLinkFn: () => ({}),
      onLinkClick: jest.fn(),
      hasNextPage: false,
    }))
    expect(jest.mocked(Placeholder).mock.calls[0][0].invisible).toBe(true)
  })

  // An empty batch remains visible while more pages are available, allowing pagination to continue.
  test('keeps the table visible when more pages are pending', () => {
    renderToStaticMarkup(createElement(JavaChangesTable, {
      libraryId: 'library',
      version: '2',
      classes: [],
      prepareLinkFn: () => ({}),
      onLinkClick: jest.fn(),
      hasNextPage: true,
    }))
    expect(jest.mocked(Placeholder).mock.calls[0][0].invisible).toBe(true)
  })
})

const changedClass: JavaApiClassListItem = {
  className: 'example.Order',
  displayName: 'Order',
  packageName: 'example',
  typeKind: 'CLASS',
  memberCount: 1,
  memberKindCounts: { FIELD: 0, CONSTRUCTOR: 0, METHOD: 1 },
  changeCounts: { breaking: 1, 'non-breaking': 0, annotation: 0 },
  changes: [],
  elements: [],
}

function renderChanges(expanded: boolean): string {
  mockExpanded = { 'example.Order': expanded }
  jest.mocked(Placeholder).mockImplementation(({ children }) => createElement('div', {}, children))
  return renderToStaticMarkup(createElement(JavaChangesTable, {
    libraryId: 'library',
    version: '2',
    previous: { previousVersion: '1' },
    classes: [changedClass],
    prepareLinkFn: () => ({}),
    onLinkClick: jest.fn(),
  }))
}

// Summary counts enable expansion, but detail requests start only after the row expands.
test('loads class changes only for an expanded row with summary counts', () => {
  renderChanges(false)
  expect(useLibraryClassChanges).not.toHaveBeenCalled()
  expect(jest.mocked(ExpandableItem).mock.calls.at(-1)?.[0].showToggler).toBe(true)
  renderChanges(true)
  expect(useLibraryClassChanges).toHaveBeenCalledWith('library', '2', { previousVersion: '1' }, 'example.Order')
  expect(jest.mocked(ChangesSubTable).mock.calls.at(-1)?.[0]).toMatchObject({ isLoading: true, columnCount: 3 })
})

// Loaded detail rows use the viewer builder to produce change descriptions.
test('renders loaded class change descriptions', () => {
  jest.mocked(useLibraryClassChanges).mockReturnValue({ data: { changes: [] }, isLoading: false, error: null })
  renderChanges(true)
  expect(jest.mocked(ChangesSubTable).mock.calls.at(-1)?.[0]).toMatchObject({
    isLoading: false,
    changes: [expect.objectContaining({ severity: 'breaking', description: 'Removed method' })],
  })
})

// Detail failures display an error in the expanded row instead of a changes subtable.
test('shows detail request failures in the expanded row', () => {
  jest.mocked(useLibraryClassChanges).mockReturnValue({
    data: undefined,
    isLoading: false,
    error: new Error('Detail failed'),
  })
  expect(renderChanges(true)).toContain('Detail failed')
  expect(ChangesSubTable).not.toHaveBeenCalled()
})
