import { createElement, type FC } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { useSearchParams } from 'react-router'

import type { JavaApiClassListItem } from '@netcracker/qubership-apihub-api-doc-viewer'

import { useSelectedJavaClass } from './useSelectedJavaClass'

jest.mock('react-router', () => ({ useSearchParams: jest.fn() }))

const CLASSES: JavaApiClassListItem[] = ['Hidden', 'First', 'Second'].map(className => ({
  className: className,
  displayName: className,
  packageName: '',
  typeKind: 'CLASS',
  memberCount: 0,
  memberKindCounts: { FIELD: 0, CONSTRUCTOR: 0, METHOD: 0 },
  changeCounts: { breaking: 0, 'non-breaking': 0, annotation: 0 },
  changes: [],
  elements: [],
}))

beforeEach(() => jest.clearAllMocks())

describe('Java class selection', () => {
  // An explicit selection survives filtering and incomplete results; an empty selection uses the first visible class.
  test.each([
    ['a selected class hidden by filters', 'Hidden', CLASSES.slice(1), 'Hidden'],
    ['a selected visible class', 'Second', CLASSES.slice(1), 'Second'],
    ['a selected class missing from loaded results', 'Missing', CLASSES.slice(1), 'Missing'],
    ['a selected class before results load', 'Hidden', [], 'Hidden'],
    ['no selection with visible classes', null, CLASSES.slice(1), 'First'],
    ['no selection or visible classes', null, [], 'empty'],
    ['an empty selection with visible classes', '', CLASSES.slice(1), 'First'],
    ['a blank selection with visible classes', '   ', CLASSES.slice(1), 'First'],
    ['an empty selection without visible classes', '', [], 'empty'],
    ['a blank selection without visible classes', '   ', [], 'empty'],
  ])('resolves %s to the expected class', (_case, selectedName, displayed, expected) => {
    const params = new URLSearchParams()
    if (selectedName !== null) {
      params.set('javaClass', selectedName)
    }
    jest.mocked(useSearchParams).mockReturnValue([params, jest.fn()])
    const Probe: FC = () => {
      const [selected] = useSelectedJavaClass(displayed)
      return createElement('span', undefined, selected ?? 'empty')
    }
    expect(renderToStaticMarkup(createElement(Probe))).toBe(`<span>${expected}</span>`)
  })
})
