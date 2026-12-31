import { getColorDistance } from './colorDistance'

describe('getColorDistance', () => {
  test('puts black and white 100 apart', () => {
    expect(getColorDistance([0, 0, 0], [255, 255, 255])).toBeCloseTo(100, 3)
  })

  test('applies the rotation term to blues', () => {
    expect(getColorDistance([0, 52, 195], [0, 58, 184])).toBeCloseTo(2.389, 3)
  })

  test('takes the shorter way around the hue circle', () => {
    expect(getColorDistance([255, 82, 96], [255, 82, 160])).toBeCloseTo(15.977, 3)
  })
})
