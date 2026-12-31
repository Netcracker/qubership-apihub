import type { PaletteOptions } from '@mui/material/styles/createPalette'
import {
  COLOR_BLUE_SONIC,
  COLOR_GREEN_PIGMENT,
  COLOR_GREY_CLOUD,
  COLOR_GREY_LONDON_FOG,
  COLOR_GREY_MAGNET,
  COLOR_GREY_NIAGARA,
  COLOR_GREY_PERIWINKLE,
  COLOR_GREY_PIGEON,
  COLOR_GREY_SMOKE,
  COLOR_RED_AMARANT,
  COLOR_YELLOW_DIAMOND,
  DEFAULT_TEXT_COLOR,
  SECONDARY_TEXT_COLOR,
} from './colors'

export function createPalette(): PaletteOptions {
  return {
    // Default
    background: {
      default: COLOR_GREY_CLOUD,
    },
    text: {
      primary: DEFAULT_TEXT_COLOR,
      secondary: SECONDARY_TEXT_COLOR,
    },
    error: {
      main: COLOR_RED_AMARANT,
      light: '#FFEAE9',
    },
    primary: {
      main: COLOR_BLUE_SONIC,
      light: '#E1F0FE',
      dark: '#0052EE',
    },
    secondary: {
      main: COLOR_GREEN_PIGMENT,
      light: '#D0FAD4',
    },
    warning: {
      main: COLOR_YELLOW_DIAMOND,
      light: '#FFF4CC',
    },
    // The greys of the design library, each at the shade of its lightness. MUI fills in the other shades.
    grey: {
      100: COLOR_GREY_CLOUD,
      200: COLOR_GREY_SMOKE,
      300: COLOR_GREY_LONDON_FOG,
      400: COLOR_GREY_PERIWINKLE,
      500: COLOR_GREY_NIAGARA,
      600: COLOR_GREY_PIGEON,
      800: COLOR_GREY_MAGNET,
    },
    // Override colors of interactive UI elements for more precise mockup compliance
    action: {
      active: SECONDARY_TEXT_COLOR,
      disabled: 'rgba(98, 109, 130, 0.5)', // Corresponds to SECONDARY_TEXT_COLOR with 50% opacity
    },
    ...{
      hint: {
        main: COLOR_GREY_PERIWINKLE,
      },
      information: { // because 'info' is already taken by MUI
        main: '#61AAF2',
      },
    },
  }
}

export const DEFAULT_PAPER_SHADOW =
  '0px 1px 1px rgba(4, 10, 21, 0.04), 0px 3px 14px rgba(4, 12, 29, 0.09), 0px 0px 1px rgba(7, 13, 26, 0.27)'
