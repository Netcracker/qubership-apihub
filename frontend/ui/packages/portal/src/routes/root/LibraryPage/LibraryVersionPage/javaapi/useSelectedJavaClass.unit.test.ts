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

describe('useSelectedJavaClass', () => {
  test.each([
    ['Hidden', CLASSES.slice(1), 'Hidden'],
    ['Second', CLASSES.slice(1), 'Second'],
    ['Missing', CLASSES.slice(1), 'Missing'],
    ['Hidden', [], 'Hidden'],
    [null, CLASSES.slice(1), 'First'],
    [null, [], 'empty'],
    ['', CLASSES.slice(1), 'First'],
    ['   ', CLASSES.slice(1), 'First'],
    ['', [], 'empty'],
    ['   ', [], 'empty'],
  ])('resolves %s independently of the loaded classes', (selectedName, displayed, expected) => {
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
