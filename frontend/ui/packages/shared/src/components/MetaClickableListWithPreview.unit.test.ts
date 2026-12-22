import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Resizable } from 're-resizable'

import { useResizeObserver } from '../hooks/common/useResizeObserver'
import { NAVIGATION_MAX_WIDTH, NAVIGATION_MIN_WIDTH } from '../utils/page-layouts'
import { MetaClickableListWithPreview } from './MetaClickableListWithPreview'

jest.mock('re-resizable', () => ({ Resizable: jest.fn(() => null) }))
jest.mock('../hooks/common/useResizeObserver', () => ({ useResizeObserver: jest.fn() }))
jest.mock('../hooks/common/useIntersectionObserver', () => ({ useIntersectionObserver: jest.fn() }))
jest.mock('./Placeholder', () => ({ Placeholder: () => null, NAVIGATION_PLACEHOLDER_AREA: 'navigation' }))

beforeEach(() => jest.clearAllMocks())

// Navigation bounds apply only when enabled; the default preserves the supplied maximum and disables width observation.
test.each([
  ['uses the supplied bounds by default', false],
  ['uses navigation bounds when enabled', true],
] as const)('%s', (_case, clampListToNavigationWidth) => {
  jest.mocked(useResizeObserver).mockImplementationOnce((_ref, onResize) => onResize(1000))
  renderToStaticMarkup(createElement(MetaClickableListWithPreview<string>, {
    items: [], getItemKey: item => item, renderTitle: item => item, initialSize: 600, maxWidth: 900,
    ...(clampListToNavigationWidth ? { clampListToNavigationWidth: true } : {}),
  }))
  const [props] = jest.mocked(Resizable).mock.calls.at(-1)!
  expect(props.minWidth).toBe(clampListToNavigationWidth ? 1000 - NAVIGATION_MAX_WIDTH : undefined)
  expect(props.maxWidth).toBe(clampListToNavigationWidth ? 1000 - NAVIGATION_MIN_WIDTH : 900)
  expect(jest.mocked(useResizeObserver).mock.calls.at(-1)?.[2]).toBe(clampListToNavigationWidth)
})
