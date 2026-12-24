import {
  Box,
  type Palette,
  styled,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
  useTheme,
} from '@mui/material'
import { grey as muiGrey } from '@mui/material/colors'
import { alpha, decomposeColor } from '@mui/material/styles'
import type { Meta, StoryObj } from '@storybook/react-vite'
import type { FC, ReactNode } from 'react'

import type { HardCodedColor } from '../../.storybook/hardCodedColors'
import * as colors from '../themes/colors'
import { getColorDistance } from './commons/colorDistance'

// Defined in .storybook/main.ts
declare const __HARD_CODED_COLORS__: readonly HardCodedColor[]

type ColorConstantName = Extract<keyof typeof colors, `COLOR_${string}`>

type LibraryColor = Readonly<{
  /** The name in the design library. */
  name: string
  constant: ColorConstantName
}>

type Rgba = Readonly<{
  rgb: readonly [red: number, green: number, blue: number]
  opacity: number
}>

type Match = Readonly<{
  color: LibraryColor
  distance: number
}>

type PaletteColor = Readonly<{
  /** The path in the palette, such as `error.light`. */
  path: string
  value: string
}>

type GreyShade = keyof typeof muiGrey

type UsedColor = Readonly<{
  key: string
  value: string
  title: string
  usage?: ReactNode
}>

const BASE_PALETTE: readonly LibraryColor[] = [
  { name: 'Blue/Naval', constant: 'COLOR_BLUE_NAVAL' },
  { name: 'Blue/Cobalt', constant: 'COLOR_BLUE_COBALT' },
  { name: 'Blue/Denim', constant: 'COLOR_BLUE_DENIM' },
  { name: 'Blue/Sonic', constant: 'COLOR_BLUE_SONIC' },
  { name: 'Blue/Winter Sky', constant: 'COLOR_BLUE_WINTER_SKY' },
  { name: 'Blue/Frost', constant: 'COLOR_BLUE_FROST' },
  { name: 'Blue/Iceberg', constant: 'COLOR_BLUE_ICEBERG' },
  { name: 'Grey/Magnet', constant: 'COLOR_GREY_MAGNET' },
  { name: 'Grey/Pigeon', constant: 'COLOR_GREY_PIGEON' },
  { name: 'Grey/Niagara', constant: 'COLOR_GREY_NIAGARA' },
  { name: 'Grey/Periwinkle', constant: 'COLOR_GREY_PERIWINKLE' },
  { name: 'Grey/London Fog', constant: 'COLOR_GREY_LONDON_FOG' },
  { name: 'Grey/Smoke', constant: 'COLOR_GREY_SMOKE' },
  { name: 'Grey/Cloud', constant: 'COLOR_GREY_CLOUD' },
  { name: 'Green/Pigment Green', constant: 'COLOR_GREEN_PIGMENT' },
  { name: 'Green/Green Mint', constant: 'COLOR_GREEN_MINT' },
  { name: 'Red/Amarant', constant: 'COLOR_RED_AMARANT' },
  { name: 'Red/Rose Quartz', constant: 'COLOR_RED_ROSE_QUARTZ' },
  { name: 'Yellow/Yellow Diamond', constant: 'COLOR_YELLOW_DIAMOND' },
  { name: 'Yellow/Sand', constant: 'COLOR_YELLOW_SAND' },
  { name: 'Octopus Ink', constant: 'COLOR_OCTOPUS_INK' },
  { name: 'Calcium', constant: 'COLOR_CALCIUM' },
]

const LIBRARY_TOKENS: readonly LibraryColor[] = [
  { name: 'For Elements/BG', constant: 'COLOR_ELEMENTS_BACKGROUND' },
  { name: 'For Elements/Grey Solid/Idle', constant: 'COLOR_GREY_SOLID_IDLE' },
  { name: 'For Elements/Grey Solid/Hover', constant: 'COLOR_GREY_SOLID_HOVER' },
  { name: 'For Elements/Grey Transp./Hover', constant: 'COLOR_GREY_TRANSPARENT_HOVER' },
  { name: 'For Elements/.Blue/Hover', constant: 'COLOR_BLUE_HOVER' },
  { name: 'Background/Unclassified', constant: 'COLOR_BACKGROUND_UNCLASSIFIED' },
]

const LIBRARY_CONSTANTS = new Set<string>([...BASE_PALETTE, ...LIBRARY_TOKENS].map(({ constant }) => constant))

const OTHER_CONSTANTS: readonly UsedColor[] = Object.entries(colors)
  .filter(([constant, value]) => isColor(value) && !LIBRARY_CONSTANTS.has(constant))
  .map(([constant, value]) => ({ key: constant, value: value, title: constant }))

const GREY_SHADES = Object.keys(muiGrey) as unknown as readonly GreyShade[]
const GREY_GROUP = 'grey'

const EXACT_MATCH_DISTANCE = 0.05
const CLOSE_MATCH_DISTANCE = 3

const colorParser = document.createElement('canvas').getContext('2d')!

type ColorsPageProps = Readonly<{
  title: string
  description: string
  children: ReactNode
}>

const ColorsPage: FC<ColorsPageProps> = ({ title, description, children }) => (
  <Box p={2}>
    <Typography variant="h4" gutterBottom>{title}</Typography>
    <Typography variant="body1" color="text.secondary" mb={3}>{description}</Typography>
    {children}
  </Box>
)

ColorsPage.displayName = 'ColorsPage'

const LibraryColors: FC<{ library: readonly LibraryColor[] }> = ({ library }) => (
  <SwatchGrid>
    {library.map(({ name, constant }) => (
      <LabeledSwatch
        key={constant}
        value={colors[constant]}
        title={`${name}, ${colors[constant]}`}
        description={constant}
      />
    ))}
  </SwatchGrid>
)

LibraryColors.displayName = 'LibraryColors'

const GreyColorsTable: FC = () => {
  const { palette } = useTheme()
  const otherPaletteColors = getPaletteColors(palette).filter(({ path }) => !path.startsWith(`${GREY_GROUP}.`))
  const overriddenShades = GREY_SHADES.filter(shade => !isSameColor(palette.grey[shade], muiGrey[shade]))
  const defaultShades = GREY_SHADES.filter(shade => !overriddenShades.includes(shade))
  return (
    <>
      <TableContainer>
        <ColorTable size="small">
          <TableHead>
            <TableRow>
              <TableCell>Key</TableCell>
              <TableCell>MUI default</TableCell>
              <TableCell>Design library</TableCell>
              <TableCell>Distance</TableCell>
              <TableCell>Same color in the palette</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {overriddenShades.map(shade => {
              const value = palette.grey[shade]
              const defaultValue = muiGrey[shade]
              const libraryColor = BASE_PALETTE.find(({ constant }) => isSameColor(colors[constant], value))
              return (
                <TableRow key={shade}>
                  <ColorCell>{getGreyKey(shade)}</ColorCell>
                  <ColorCell>
                    <LabeledSwatch value={defaultValue} title={defaultValue.toUpperCase()} />
                  </ColorCell>
                  <ColorCell>
                    <LabeledSwatch value={value} title={value} description={libraryColor?.name} />
                  </ColorCell>
                  <ColorCell>
                    {getColorDistance(parseColor(defaultValue).rgb, parseColor(value).rgb).toFixed(1)}
                  </ColorCell>
                  <ColorCell>
                    {otherPaletteColors
                      .filter(paletteColor => isSameColor(paletteColor.value, value))
                      .map(({ path }) => path)
                      .join(', ')}
                  </ColorCell>
                </TableRow>
              )
            })}
          </TableBody>
        </ColorTable>
      </TableContainer>
      <Typography variant="body2" color="text.secondary" mt={2}>
        {`Shades that keep the default of MUI: ${defaultShades.map(getGreyKey).join(', ')}.`}
      </Typography>
    </>
  )
}

GreyColorsTable.displayName = 'GreyColorsTable'

const MuiThemeColors: FC = () => {
  const { palette } = useTheme()
  const usedColors = getPaletteColors(palette).map(({ path, value }) => ({ key: path, value: value, title: path }))
  return <UsedColorsTable usedColors={usedColors} />
}

MuiThemeColors.displayName = 'MuiThemeColors'

const UsedColorsTable: FC<{ usedColors: readonly UsedColor[] }> = ({ usedColors }) => {
  const hasUsage = usedColors.some(({ usage }) => usage)
  return (
    <TableContainer>
      <ColorTable size="small">
        <TableHead>
          <TableRow>
            <TableCell>Color</TableCell>
            <TableCell>Closest in the base palette</TableCell>
            <TableCell>Library token, when closer</TableCell>
            {hasUsage && <TableCell>Used in</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          {usedColors.map(({ key, value, title, usage }) => {
            const { opacity } = parseColor(value)
            const baseMatch = findClosest(value, BASE_PALETTE)
            const tokenMatch = findClosest(value, LIBRARY_TOKENS)
            const isTokenCloser = !!baseMatch && !!tokenMatch && tokenMatch.distance < baseMatch.distance
            return (
              <TableRow key={key}>
                <ColorCell>
                  <LabeledSwatch value={value} title={title} description={value} />
                </ColorCell>
                <ColorCell>
                  <MatchCell match={baseMatch} opacity={opacity} />
                </ColorCell>
                <ColorCell>{isTokenCloser && <MatchCell match={tokenMatch} opacity={opacity} />}</ColorCell>
                {hasUsage && <ColorCell>{usage}</ColorCell>}
              </TableRow>
            )
          })}
        </TableBody>
      </ColorTable>
    </TableContainer>
  )
}

UsedColorsTable.displayName = 'UsedColorsTable'

type MatchCellProps = Readonly<{
  match: Match | undefined
  opacity: number
}>

const MatchCell: FC<MatchCellProps> = ({ match, opacity }) => {
  if (!match) {
    return null
  }
  const { color: { name, constant }, distance } = match
  const value = colors[constant]
  const isOpaque = parseColor(value).opacity === 1
  return (
    <LabeledSwatch
      value={isOpaque ? alpha(value, opacity) : value}
      title={isOpaque && opacity < 1 ? `${name}, opacity ${opacity}` : name}
      description={getDistanceText(distance)}
    />
  )
}

MatchCell.displayName = 'MatchCell'

type LabeledSwatchProps = Readonly<{
  value: string
  title: string
  description?: string
}>

const LabeledSwatch: FC<LabeledSwatchProps> = ({ value, title, description }) => (
  <SwatchRow>
    <Swatch value={value} />
    <Box>
      <Typography variant="body2">{title}</Typography>
      {description && <Typography variant="body2" color="text.secondary">{description}</Typography>}
    </Box>
  </SwatchRow>
)

LabeledSwatch.displayName = 'LabeledSwatch'

const Swatch = styled(Box, { shouldForwardProp: prop => prop !== 'value' })<{ value: string }>(({ theme, value }) => ({
  flexShrink: 0,
  width: 56,
  height: 32,
  borderRadius: 4,
  border: `1px solid ${theme.palette.divider}`,
  backgroundColor: value,
}))

const SwatchRow = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(1.5),
}))

const SwatchGrid = styled(Box)(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
  gap: theme.spacing(2),
  marginBottom: theme.spacing(4),
}))

// The theme fixes the layout of tables, which gives every column the same width whatever it holds
const ColorTable = styled(Table)({
  tableLayout: 'auto',
})

// A row can hold a long list of files, so its colors stay at the top. The names of the colors keep to one line, except
// in the last column, which holds the files.
const ColorCell = styled(TableCell)({
  verticalAlign: 'top',
  whiteSpace: 'nowrap',
})

const FileList = styled(Typography)({
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-all',
})

const meta: Meta = {
  title: 'Design System/Colors',
  parameters: {
    layout: 'fullscreen',
  },
}

export default meta

export const DesignLibrary: StoryObj = {
  render: () => (
    <ColorsPage
      title="Design library"
      description="A component takes the key of the MUI palette that holds the color, and a constant only without one."
    >
      <Typography variant="h6" gutterBottom>Base palette</Typography>
      <LibraryColors library={BASE_PALETTE} />
      <Typography variant="h6" gutterBottom>Tokens outside the base palette</Typography>
      <LibraryColors library={LIBRARY_TOKENS} />
    </ColorsPage>
  ),
}

export const GreyPalette: StoryObj = {
  render: () => (
    <ColorsPage
      title="Grey palette"
      description="The shades of theme.palette.grey that take a grey of the design library in place of the MUI default."
    >
      <GreyColorsTable />
    </ColorsPage>
  ),
}

export const OtherConstants: StoryObj = {
  render: () => (
    <ColorsPage
      title="Other color constants"
      description="The constants of themes/colors.ts that are not named after a color of the design library."
    >
      <UsedColorsTable usedColors={OTHER_CONSTANTS} />
    </ColorsPage>
  ),
}

export const MuiTheme: StoryObj = {
  render: () => (
    <ColorsPage title="MUI theme" description="The palette of the shared theme next to the design library.">
      <MuiThemeColors />
    </ColorsPage>
  ),
}

export const HardCoded: StoryObj = {
  render: () => (
    <ColorsPage
      title="Hard-coded colors"
      description="The colors written as literals in the sources of the Portal, the Agents app, and the shared package."
    >
      <UsedColorsTable usedColors={getHardCodedColors()} />
    </ColorsPage>
  ),
}

/** Lists every color of a palette, also the ones that MUI adds; a value that is no color stays out. */
function getPaletteColors(palette: Palette): PaletteColor[] {
  return Object.entries(palette).flatMap(([group, groupValue]) => {
    const entries: [path: string, value: unknown][] = typeof groupValue === 'string'
      ? [[group, groupValue]]
      : Object.entries(groupValue).map(([shade, value]) => [`${group}.${shade}`, value])
    return entries.flatMap(([path, value]) => (isColor(value) ? [{ path: path, value: value }] : []))
  })
}

function getGreyKey(shade: GreyShade): string {
  return `${GREY_GROUP}[${shade}]`
}

/** Groups the literals by color, whatever their notation, the most used color first. */
function getHardCodedColors(): UsedColor[] {
  const colorToLiterals = new Map<string, HardCodedColor[]>()
  __HARD_CODED_COLORS__.forEach(literal => {
    const color = toCssColor(parseColor(literal.value))
    colorToLiterals.set(color, [...colorToLiterals.get(color) ?? [], literal])
  })
  return [...colorToLiterals]
    .sort(([, first], [, second]) => second.length - first.length)
    .map(([color, literals]) => ({
      key: color,
      value: color,
      title: `Uses: ${literals.length}`,
      usage: (
        <details>
          <summary>{getPackageCounts(literals)}</summary>
          <FileList variant="body2">{literals.map(({ file, line }) => `${file}:${line}`).join('\n')}</FileList>
        </details>
      ),
    }))
}

function getPackageCounts(literals: readonly HardCodedColor[]): string {
  const packageToCount = new Map<string, number>()
  literals.forEach(({ file }) => {
    const [packageName] = file.split('/')
    packageToCount.set(packageName, (packageToCount.get(packageName) ?? 0) + 1)
  })
  return [...packageToCount].map(([packageName, count]) => `${packageName}: ${count}`).join(', ')
}

/**
 * Finds the library color closest to a color. An opaque library color can take any opacity, and a translucent one
 * matches only its own opacity.
 */
function findClosest(value: string, library: readonly LibraryColor[]): Match | undefined {
  const { rgb, opacity } = parseColor(value)
  return library
    .filter(({ constant }) => [1, opacity].includes(parseColor(colors[constant]).opacity))
    .map(color => ({ color: color, distance: getColorDistance(rgb, parseColor(colors[color.constant]).rgb) }))
    .sort((first, second) => first.distance - second.distance)[0]
}

function getDistanceText(distance: number): string {
  if (distance < EXACT_MATCH_DISTANCE) {
    return 'Same color'
  }
  const roundedDistance = distance.toFixed(1)
  const text = `Distance ${roundedDistance}`
  return Number(roundedDistance) <= CLOSE_MATCH_DISTANCE ? text : `${text}, a visible change`
}

function isColor(value: unknown): value is string {
  return typeof value === 'string' && CSS.supports('color', value)
}

function isSameColor(first: string, second: string): boolean {
  return toCssColor(parseColor(first)) === toCssColor(parseColor(second))
}

/** Reads any CSS color: the canvas returns it as `#rrggbb`, or as `rgba(...)` when it is translucent. */
function parseColor(value: string): Rgba {
  colorParser.fillStyle = value
  const [red, green, blue, opacity = 1] = decomposeColor(colorParser.fillStyle as string).values as number[]
  return { rgb: [red, green, blue], opacity: opacity }
}

function toCssColor({ rgb, opacity }: Rgba): string {
  return opacity === 1
    ? `#${rgb.map(channel => channel.toString(16).padStart(2, '0')).join('').toUpperCase()}`
    : `rgba(${[...rgb, opacity].join(', ')})`
}
