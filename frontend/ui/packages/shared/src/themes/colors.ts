// The base palette of the design library. A component takes the key of the MUI palette that holds the color, when there
// is one, and a constant otherwise. A name is COLOR, then the group and the name of the color in the library, without a
// repeated group word: "Grey/London Fog" is COLOR_GREY_LONDON_FOG, and "Green/Pigment Green" is COLOR_GREEN_PIGMENT.

export const COLOR_BLUE_NAVAL = '#002B80'

export const COLOR_BLUE_COBALT = '#003AB8'

export const COLOR_BLUE_DENIM = '#0054E5'

export const COLOR_BLUE_SONIC = '#0068FF'

export const COLOR_BLUE_WINTER_SKY = '#4FC0F8'

export const COLOR_BLUE_FROST = '#ACDAFA'

export const COLOR_BLUE_ICEBERG = '#D6EDFF'

export const COLOR_GREY_MAGNET = '#353C4E'

export const COLOR_GREY_PIGEON = '#626D82'

export const COLOR_GREY_NIAGARA = '#8F9EB4'

export const COLOR_GREY_PERIWINKLE = '#B4BFCF'

export const COLOR_GREY_LONDON_FOG = '#D5DCE3'

export const COLOR_GREY_SMOKE = '#EDF1F5'

export const COLOR_GREY_CLOUD = '#F5F5FA'

export const COLOR_GREEN_PIGMENT = '#00BB5B'

export const COLOR_GREEN_MINT = '#98FF98'

export const COLOR_RED_AMARANT = '#FF5260'

export const COLOR_RED_ROSE_QUARTZ = '#FFC8C1'

export const COLOR_YELLOW_DIAMOND = '#FFB02E'

export const COLOR_YELLOW_SAND = '#FFEA9F'

export const COLOR_OCTOPUS_INK = '#000000'

export const COLOR_CALCIUM = '#FFFFFF'

// The tokens of the design library outside its base palette, for a color that neither the MUI palette nor the base
// palette has.

// "For Elements/BG"
export const COLOR_ELEMENTS_BACKGROUND = '#F8F9FA'

// "For Elements/Grey Solid/Idle"
export const COLOR_GREY_SOLID_IDLE = '#F2F3F5'

// "For Elements/Grey Solid/Hover"
export const COLOR_GREY_SOLID_HOVER = '#ECEDEF'

// "For Elements/Grey Transp./Hover"
export const COLOR_GREY_TRANSPARENT_HOVER = 'rgba(46, 58, 82, 0.09)'

// "For Elements/.Blue/Hover"
export const COLOR_BLUE_HOVER = '#0053F1'

// "Background/Unclassified"
export const COLOR_BACKGROUND_UNCLASSIFIED = '#F0F6FD'

// The colors that the design library does not have. Add one only for a color that the design draws, and name it after its
// shade, not after the control that uses it.

export const DISABLE_COLOR = 'gray'

export const NON_LATEST_REVISION_TEXT_COLOR = '#FB8A22'

export const COLOR_PALE_GREEN = '#F2F9F1'

export const COLOR_LAVENDER_BLUE = '#E1ECFF'

// The names by purpose that the Portal and the shared components use. New code takes a key of the MUI palette or a
// constant from the sections above.

export const DEFAULT_TEXT_COLOR = COLOR_GREY_MAGNET

export const SECONDARY_TEXT_COLOR = COLOR_GREY_PIGEON

export const MESSAGE_BACKGROUND_COLOR = COLOR_BACKGROUND_UNCLASSIFIED

export const BUTTON_PRESSED_COLOR = COLOR_BLUE_COBALT

export const ICON_BUTTON_HOVER_BACKGROUND_COLOR = COLOR_GREY_SOLID_HOVER

// Shadows

export const DROPDOWN_SHADOW = '0px 6px 20px rgba(0, 0, 0, 0.15), 0px 0px 2px rgba(0, 0, 0, 0.2)'
