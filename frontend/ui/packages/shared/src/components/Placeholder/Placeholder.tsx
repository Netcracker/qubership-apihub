import Box from '@mui/material/Box'
import { styled } from '@mui/material/styles'
import Typography from '@mui/material/Typography'
import type { SxProps } from '@mui/system/styleFunctionSx'
import { type FC, memo, type PropsWithChildren, type ReactNode } from 'react'

import type { TestableProps } from '../Testable'
import everythingOkSvg from './everything-ok.svg'
import failedSvg from './failed.svg'
import noDataSvg from './no-data.svg'
import nothingFoundSvg from './nothing-found.svg'
import robotPlaceholderSvg from './robot.svg'

export const SEARCH_RAINY_DAY_PLACEHOLDER_VARIANT = 'search'
export const DATA_SUNNY_DAY_PLACEHOLDER_VARIANT = 'data-sunny-day'
export const DATA_RAINY_DAY_PLACEHOLDER_VARIANT = 'data-rainy-day'
export const ROBOT_PLACEHOLDER_VARIANT = 'robot'
export const FAILED_PLACEHOLDER_VARIANT = 'failed'

type PlaceholderVariant =
  | typeof SEARCH_RAINY_DAY_PLACEHOLDER_VARIANT
  | typeof DATA_SUNNY_DAY_PLACEHOLDER_VARIANT
  | typeof DATA_RAINY_DAY_PLACEHOLDER_VARIANT
  | typeof ROBOT_PLACEHOLDER_VARIANT
  | typeof FAILED_PLACEHOLDER_VARIANT

const PLACEHOLDER_VARIANT_TO_PICTURE_MAP: Record<PlaceholderVariant, string> = {
  [SEARCH_RAINY_DAY_PLACEHOLDER_VARIANT]: nothingFoundSvg,
  [DATA_SUNNY_DAY_PLACEHOLDER_VARIANT]: everythingOkSvg,
  [DATA_RAINY_DAY_PLACEHOLDER_VARIANT]: noDataSvg,
  [ROBOT_PLACEHOLDER_VARIANT]: robotPlaceholderSvg,
  [FAILED_PLACEHOLDER_VARIANT]: failedSvg,
}

export const NAVIGATION_PLACEHOLDER_AREA = 'navigation'
export const CONTENT_PLACEHOLDER_AREA = 'content'

type PlaceholderArea =
  | typeof NAVIGATION_PLACEHOLDER_AREA
  | typeof CONTENT_PLACEHOLDER_AREA

export type PlaceholderProps = PropsWithChildren<{
  invisible?: boolean
  area?: PlaceholderArea
  message: string | ReactNode
  variant?: PlaceholderVariant
} & PlaceholderTitleProps> & TestableProps

type PlaceholderTitleProps =
  | {
    title?: undefined
    action?: undefined
    sx?: SxProps
  }
  | {
    /** Draws the message under the title and the action under both, and scrolls when they do not fit. */
    title: string
    action?: ReactNode
    area?: typeof CONTENT_PLACEHOLDER_AREA
    sx?: undefined
  }

export const Placeholder: FC<PlaceholderProps> = memo<PlaceholderProps>(({
  invisible = false,
  variant = DATA_RAINY_DAY_PLACEHOLDER_VARIANT,
  area = CONTENT_PLACEHOLDER_AREA,
  message,
  title,
  action,
  children,
  sx,
  'data-testid': dataTestId,
}) => {
  if (invisible) {
    return (
      <>{children}</>
    )
  }

  const picture = area === CONTENT_PLACEHOLDER_AREA && (
    <PlaceholderPicture $src={PLACEHOLDER_VARIANT_TO_PICTURE_MAP[variant]} sx={sx}/>
  )

  if (title !== undefined) {
    return (
      <PlaceholderScroll>
        <PlaceholderColumn data-testid={dataTestId}>
          {picture}
          <PlaceholderText>
            <PlaceholderTitle>{title}</PlaceholderTitle>
            <PlaceholderDescription>{message}</PlaceholderDescription>
          </PlaceholderText>
          {action}
        </PlaceholderColumn>
      </PlaceholderScroll>
    )
  }

  return (
    <Box height="100%" display="flex" flexDirection="column" justifyContent="center" gap={1} data-testid={dataTestId}>
      {picture}
      <Typography
        component="div"
        variant="h6"
        textAlign="center"
        color="#8F9EB4"
        display="flex"
        justifyContent="center"
      >
        {message}
      </Typography>
    </Box>
  )
})

Placeholder.displayName = 'Placeholder'

const PlaceholderScroll = styled(Box)({
  height: '100%',
  overflowY: 'auto',
})

// A placeholder shorter than its area is centered in it, and a taller one scrolls with a gap below the action
const PlaceholderColumn = styled(Box)(({ theme }) => ({
  minHeight: '100%',
  padding: theme.spacing(3, 0),
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: theme.spacing(1),
}))

// Takes the height that the rest of the placeholder leaves, up to 300 px. With `round` on both axes, the `cover`
// size is rescaled to the box, so the SVG draws its whole picture inside it, centered
const PlaceholderPicture = styled(Box, { shouldForwardProp: prop => prop !== '$src' })<{ $src: string }>(
  ({ $src }) => ({
    flexGrow: 1,
    alignSelf: 'stretch',
    maxHeight: 300,
    backgroundImage: `url('${$src}')`,
    backgroundSize: 'cover',
    backgroundRepeat: 'round',
  }),
)

const PlaceholderText = styled(Box)(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: theme.spacing(1),
  textAlign: 'center',
}))

// The theme has no 20 px medium variant, so the title sets the size and the weight on h5; ErrorPage and
// PackageRedirectPage set the same size on h5 for their titles
const PlaceholderTitle = styled(Box)(({ theme }) => ({
  ...theme.typography.h5,
  fontSize: 20,
  fontWeight: 500,
}))

const PlaceholderDescription = styled(Box)(({ theme }) => ({
  ...theme.typography.h6,
  lineHeight: '22px',
  color: theme.palette.text.secondary,
}))
