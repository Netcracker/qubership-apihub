type Rgb = readonly [red: number, green: number, blue: number]
type Lab = readonly [lightness: number, a: number, b: number]

const DEGREE = Math.PI / 180

/**
 * The CIEDE2000 difference of two colors with channels from 0 to 255. Up to 3 is hard to see, and black and white
 * are 100 apart.
 */
export function getColorDistance(first: Rgb, second: Rgb): number {
  const [l1, a1, b1] = toLab(first)
  const [l2, a2, b2] = toLab(second)

  const meanChroma = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2
  const aScale = 1 + (1 - getChromaWeight(meanChroma)) / 2
  const c1 = Math.hypot(a1 * aScale, b1)
  const c2 = Math.hypot(a2 * aScale, b2)
  const h1 = getHue(a1 * aScale, b1)
  const h2 = getHue(a2 * aScale, b2)

  const isGrey = c1 * c2 === 0
  const isHueWrapped = Math.abs(h1 - h2) > 180
  const hueStep = isGrey ? 0 : h2 - h1 - (isHueWrapped ? Math.sign(h2 - h1) * 360 : 0)
  const hueSum = h1 + h2
  const hueTurn = hueSum < 360 ? 360 : -360
  const h = isGrey ? hueSum : (hueSum + (isHueWrapped ? hueTurn : 0)) / 2
  const l = (l1 + l2) / 2
  const c = (c1 + c2) / 2

  const t = 1 - 0.17 * cos(h - 30) + 0.24 * cos(2 * h) + 0.32 * cos(3 * h + 6) - 0.2 * cos(4 * h - 63)
  const lightness = (l2 - l1) / (1 + 0.015 * (l - 50) ** 2 / Math.sqrt(20 + (l - 50) ** 2))
  const chroma = (c2 - c1) / (1 + 0.045 * c)
  const hue = 2 * Math.sqrt(c1 * c2) * Math.sin(hueStep / 2 * DEGREE) / (1 + 0.015 * c * t)
  const rotation = -2 * getChromaWeight(c) * Math.sin(60 * DEGREE * Math.exp(-(((h - 275) / 25) ** 2)))

  return Math.sqrt(lightness ** 2 + chroma ** 2 + hue ** 2 + rotation * chroma * hue)
}

function toLab(rgb: Rgb): Lab {
  const [red, green, blue] = rgb.map(channel => {
    const value = channel / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  // The coordinates of CIE XYZ, divided by those of the D65 white
  const [x, y, z] = [
    (0.4124564 * red + 0.3575761 * green + 0.1804375 * blue) / 0.95047,
    0.2126729 * red + 0.7151522 * green + 0.072175 * blue,
    (0.0193339 * red + 0.119192 * green + 0.9503041 * blue) / 1.08883,
  ].map(value => (value > 0.008856 ? Math.cbrt(value) : 7.787 * value + 16 / 116))
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}

function getChromaWeight(chroma: number): number {
  return Math.sqrt(chroma ** 7 / (chroma ** 7 + 25 ** 7))
}

function getHue(a: number, b: number): number {
  return (Math.atan2(b, a) / DEGREE + 360) % 360
}

function cos(degrees: number): number {
  return Math.cos(degrees * DEGREE)
}
