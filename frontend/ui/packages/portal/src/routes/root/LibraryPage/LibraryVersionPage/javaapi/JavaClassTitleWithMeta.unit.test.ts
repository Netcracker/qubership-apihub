import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { OverflowTooltip } from '@netcracker/qubership-apihub-ui-shared/components/OverflowTooltip'

import { JavaClassTitleWithMeta } from './JavaClassTitleWithMeta'
import { toLibraryClassListItems } from './libraryClassDocument'

jest.mock('@netcracker/qubership-apihub-api-doc-viewer', () => ({ JavaElementIcon: () => null }))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/OverflowTooltip', () => ({
  OverflowTooltip: jest.fn(() => null),
}))

test.each([
  ['com$vendor.api.Order', 'com$vendor.api.Order'],
  ['com$vendor.api.$Order$Entry', 'com$vendor.api.$Order.Entry'],
  ['$Order', '$Order'],
])('shows the canonical tooltip for %s', (classId, name) => {
  const [javaClass] = toLibraryClassListItems([{
    classId: classId,
    kind: 'class',
    qualifiedName: classId,
    modifiers: [],
    deprecated: false,
    methodCount: 0,
    constructorCount: 0,
    fieldCount: 0,
  }])
  renderToStaticMarkup(createElement(JavaClassTitleWithMeta, { javaClass: javaClass, onlyTitle: true }))

  expect(jest.mocked(OverflowTooltip).mock.calls.at(-1)?.[0].title).toBe(name)
})
