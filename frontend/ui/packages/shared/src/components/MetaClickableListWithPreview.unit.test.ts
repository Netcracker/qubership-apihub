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

test.each([false, true])('applies navigation width bounds only when opted in (%s)', clampListToNavigationWidth => {
  jest.mocked(useResizeObserver).mockImplementationOnce((_ref, onResize) => onResize(1000))
  const html = renderToStaticMarkup(createElement(MetaClickableListWithPreview<string>, {
    items: [], getItemKey: item => item, renderTitle: item => item, initialSize: 600, maxWidth: 900,
    ...(clampListToNavigationWidth ? { clampListToNavigationWidth: true } : {}),
  }))
  const [props] = jest.mocked(Resizable).mock.calls.at(-1)!
  expect(props.minWidth).toBe(clampListToNavigationWidth ? 1000 - NAVIGATION_MAX_WIDTH : undefined)
  expect(props.maxWidth).toBe(clampListToNavigationWidth ? 1000 - NAVIGATION_MIN_WIDTH : 900)
  expect(html).toContain(clampListToNavigationWidth
    ? `grid-template-columns:minmax(${NAVIGATION_MIN_WIDTH}px, 1fr) auto`
    : 'grid-template-columns:1fr auto')
})
