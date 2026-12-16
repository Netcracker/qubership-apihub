import { getContainerWidth } from './useResizeObserver'

describe('getContainerWidth', () => {
  it('rounds a fractional content width down, so the columns sized from it fit the container', () => {
    expect(getContainerWidth({ contentRect: { width: 620.71 } })).toBe(620)
  })

  it('keeps a whole content width', () => {
    expect(getContainerWidth({ contentRect: { width: 800 } })).toBe(800)
  })
})
