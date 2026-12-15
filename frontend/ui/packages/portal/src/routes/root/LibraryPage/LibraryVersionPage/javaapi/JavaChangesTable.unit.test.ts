import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import type { JavaApiClassListItem } from '@netcracker/qubership-apihub-api-doc-viewer'
import { Placeholder } from '@netcracker/qubership-apihub-ui-shared/components/Placeholder'

import { JavaChangesTable } from './JavaChangesTable'

jest.mock('@netcracker/qubership-apihub-api-doc-viewer', () => ({
  JavaApiChangeActions: { ADDED: 'added', REMOVED: 'removed', CHANGED: 'changed' },
}))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/Placeholder', () => ({
  CONTENT_PLACEHOLDER_AREA: 'content', Placeholder: jest.fn(() => null),
}))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/Changes', () => ({ Changes: () => null }))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/ColumnDelimiter', () => ({ ColumnDelimiter: () => null }))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/CustomTableHeadCell', () => ({
  CustomTableHeadCell: () => null,
}))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/ExpandableItem', () => ({ ExpandableItem: () => null }))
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
  DEFAULT_CONTAINER_WIDTH: 1000, useColumnsSizing: () => ({}),
}))
jest.mock('@netcracker/qubership-apihub-ui-shared/widgets/ChangesViewWidget/components/ChangesSubTable', () => ({
  ChangesSubTable: () => null,
}))
jest.mock('./JavaClassTitleWithMeta', () => ({ JavaClassTitleWithMeta: () => null }))

beforeEach(() => jest.clearAllMocks())

describe('Java changes empty state', () => {
  test.each([undefined, 'No changes match your filters.'])('uses empty message %s', emptyMessage => {
    renderToStaticMarkup(createElement(JavaChangesTable, {
      classes: [], prepareLinkFn: () => ({}), onLinkClick: jest.fn(), emptyMessage: emptyMessage,
    }))
    expect(jest.mocked(Placeholder).mock.calls[0][0]).toMatchObject({
      area: 'content', invisible: false, message: emptyMessage ?? 'No changes',
    })
  })

  test('keeps populated results visible without another page', () => {
    const javaClass: JavaApiClassListItem = {
      className: 'example.Order', displayName: 'Order', packageName: 'example', typeKind: 'CLASS',
      memberCount: 0, memberKindCounts: { FIELD: 0, CONSTRUCTOR: 0, METHOD: 0 },
      changeCounts: { breaking: 0, 'non-breaking': 0, annotation: 0 }, changes: [], elements: [],
    }
    renderToStaticMarkup(createElement(JavaChangesTable, {
      classes: [javaClass], prepareLinkFn: () => ({}), onLinkClick: jest.fn(), hasNextPage: false,
    }))
    expect(jest.mocked(Placeholder).mock.calls[0][0].invisible).toBe(true)
  })

  test('keeps the table visible when more pages are pending', () => {
    renderToStaticMarkup(createElement(JavaChangesTable, {
      classes: [], prepareLinkFn: () => ({}), onLinkClick: jest.fn(), hasNextPage: true,
    }))
    expect(jest.mocked(Placeholder).mock.calls[0][0].invisible).toBe(true)
  })
})
