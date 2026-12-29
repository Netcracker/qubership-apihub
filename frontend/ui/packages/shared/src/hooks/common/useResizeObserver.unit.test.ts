import { getContainerWidth } from './useResizeObserver'

describe('getContainerWidth', () => {
  test('rounds a fractional content width down, so the columns sized from it fit the container', () => {
    expect(getContainerWidth({ contentRect: { width: 620.71 } })).toBe(620)
  })
})
