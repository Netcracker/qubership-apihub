import type { Theme } from '@mui/material/styles'
import { theme as sharedTheme } from '@netcracker/qubership-apihub-ui-shared/themes/theme'

import { createAutocompleteOverrides } from './overrides/autocomplete'
import { getScrollbarStyles, MEDIUM_SCROLLBAR } from './overrides/scrollbar'
import { createSelectOverrides } from './overrides/select'

/**
 * The theme of the Agents app: the shared theme, in which every autocomplete and select follows the select of the
 * design library, every scrollbar the scrollbar of the library, and every button keeps its label on one line. The
 * components are spread rather than merged with `createTheme`, which would deep-clone the elements of the icons.
 */
export const theme: Theme = {
  ...sharedTheme,
  components: {
    ...sharedTheme.components,
    MuiAutocomplete: createAutocompleteOverrides(sharedTheme.components?.MuiAutocomplete),
    MuiSelect: createSelectOverrides(sharedTheme.components?.MuiSelect),
    MuiButton: {
      ...sharedTheme.components?.MuiButton,
      variants: [
        ...(sharedTheme.components?.MuiButton?.variants ?? []),
        // Empty props match every button. A small button, the default size, is 32px high and would cut a second line
        // of its label
        { props: {}, style: { whiteSpace: 'nowrap' } },
      ],
    },
    // Replaces the 8px dark thumb of the shared baseline, which the Portal keeps
    MuiCssBaseline: {
      ...sharedTheme.components?.MuiCssBaseline,
      styleOverrides: getScrollbarStyles('', MEDIUM_SCROLLBAR),
    },
  },
}
