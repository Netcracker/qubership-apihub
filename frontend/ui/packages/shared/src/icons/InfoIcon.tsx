import { createSvgIcon, type SvgIconProps } from '@mui/material'
import { forwardRef } from 'react'

import type { TestableProps } from '../components/Testable'

type InfoIconProps = SvgIconProps & TestableProps

const InfoSvgIcon = createSvgIcon(
  <svg viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">
    <path d="M17 10C17 13.866 13.866 17 10 17C6.134 17 3 13.866 3 10C3 6.134 6.134 3 10 3C13.866 3 17 6.134 17 10ZM10 18.5C14.6944 18.5 18.5 14.6944 18.5 10C18.5 5.3056 14.6944 1.5 10 1.5C5.3056 1.5 1.5 5.3056 1.5 10C1.5 14.6944 5.3056 18.5 10 18.5Z" />
    <path d="M10 14.1501C10.4142 14.1501 10.75 13.8143 10.75 13.4001L10.75 9.90005C10.75 9.48585 10.4142 9.15005 10 9.15005C9.5858 9.15005 9.25 9.48585 9.25 9.90005V13.4001C9.25 13.8143 9.5858 14.1501 10 14.1501Z" />
    <path d="M10.9 6.75005C10.9 7.24715 10.4971 7.65005 10 7.65005C9.50301 7.65005 9.10001 7.24715 9.10001 6.75005C9.10001 6.25295 9.50301 5.85005 10 5.85005C10.4971 5.85005 10.9 6.25295 10.9 6.75005Z" />
  </svg>,
  'Info',
)

export const InfoIcon = forwardRef<SVGSVGElement, InfoIconProps>(({
  fontSize = 'small',
  color,
  opacity = color === undefined ? 0.9 : undefined,
  'data-testid': dataTestId = 'InfoIcon',
  ...props
}, ref) => (
  <InfoSvgIcon ref={ref} fontSize={fontSize} color={color ?? 'action'} opacity={opacity} data-testid={dataTestId} {...props} />
))

InfoIcon.displayName = 'InfoIcon'
