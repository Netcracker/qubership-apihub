import type { Theme } from '@mui/material/styles'
import type { Components } from '@mui/material/styles/components'

import {
  COLOR_BLUE_HOVER,
  COLOR_BLUE_SONIC,
  COLOR_GREY_NIAGARA,
  COLOR_GREY_PERIWINKLE,
  COLOR_GREY_SOLID_IDLE,
} from '../colors'

type CheckboxOverrides = NonNullable<Components<Theme>['MuiCheckbox']>

export const CHECKBOX_OVERRIDES: CheckboxOverrides = {
  defaultProps: {
    size: 'small',
    disableRipple: true,
    icon: (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="0.5" y="0.5" width="15" height="15" rx="3.5" fill="white" stroke={COLOR_GREY_PERIWINKLE} />
      </svg>
    ),
    checkedIcon: (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="0.5" y="0.5" width="15" height="15" rx="3.5" fill={COLOR_BLUE_SONIC} stroke={COLOR_BLUE_SONIC} />
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M12.1757 4.76285C12.5828 5.13604 12.6104 5.76861 12.2372 6.17572L7.79324 11.0236C7.19873 11.6722 6.17628 11.6722 5.58177 11.0236L3.76285 9.03936C3.38966 8.63224 3.41716 7.99968 3.82428 7.62648C4.2314 7.25329 4.86397 7.28079 5.23716 7.68791L6.68751 9.27011L10.7629 4.82428C11.136 4.41716 11.7686 4.38965 12.1757 4.76285Z"
          fill="white"
        />
      </svg>
    ),
    indeterminateIcon: (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="0.5" y="0.5" width="15" height="15" rx="3.5" fill="white" stroke={COLOR_GREY_PERIWINKLE} />
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M4 8C4 6.89543 4.89543 6 6 6H10C11.1046 6 12 6.89543 12 8C12 9.10457 11.1046 10 10 10H6C4.89543 10 4 9.10457 4 8Z"
          fill={COLOR_BLUE_SONIC}
        />
      </svg>
    ),
  },
  styleOverrides: {
    root: {
      paddingLeft: 12,
      paddingRight: 8,
      paddingTop: 4,
      paddingBottom: 4,
      // The icons above have fixed colors, so the hover and the disabled state recolor the box (`rect`) and the
      // mark (`path`) of each icon
      '&:not(.Mui-disabled):hover, .MuiFormControlLabel-root:hover > &:not(.Mui-disabled)': {
        '& rect': {
          fill: COLOR_GREY_SOLID_IDLE,
        },
        '&.Mui-checked:not(.MuiCheckbox-indeterminate) rect': {
          fill: COLOR_BLUE_HOVER,
          stroke: COLOR_BLUE_HOVER,
        },
      },
      '&.Mui-disabled svg': {
        opacity: 0.5,
        '& rect': {
          fill: COLOR_GREY_SOLID_IDLE,
          stroke: COLOR_GREY_PERIWINKLE,
        },
        '& path': {
          fill: COLOR_GREY_NIAGARA,
        },
      },
    },
  },
}
