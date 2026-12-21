import { Box, Button, styled } from '@mui/material'
import { type FC, memo, type ReactNode } from 'react'

import failedIllustration from '@netcracker/qubership-apihub-ui-shared/components/Placeholder/failed.svg'
import noDataIllustration from '@netcracker/qubership-apihub-ui-shared/components/Placeholder/no-data.svg'
import type { TestableProps } from '@netcracker/qubership-apihub-ui-shared/components/Testable'

export const NO_DATA_EMPTY_STATE_VARIANT = 'no-data'
export const FAILED_EMPTY_STATE_VARIANT = 'failed'

type EmptyStateVariant =
  | typeof NO_DATA_EMPTY_STATE_VARIANT
  | typeof FAILED_EMPTY_STATE_VARIANT

type EmptyStateProps = {
  variant: EmptyStateVariant
  title: string
  /** The lines of the description, each rendered on a line of its own. */
  lines: ReadonlyArray<string>
  action?: ReactNode
} & TestableProps

const EMPTY_STATE_VARIANT_TO_ILLUSTRATION_MAP: Record<EmptyStateVariant, string> = {
  [NO_DATA_EMPTY_STATE_VARIANT]: noDataIllustration,
  [FAILED_EMPTY_STATE_VARIANT]: failedIllustration,
}

export const EmptyState: FC<EmptyStateProps> = memo<EmptyStateProps>(({
  variant,
  title,
  lines,
  action,
  'data-testid': dataTestId,
}) => (
  <EmptyStateScroll>
    <EmptyStateBox data-testid={dataTestId}>
      <EmptyStateIllustration src={EMPTY_STATE_VARIANT_TO_ILLUSTRATION_MAP[variant]} alt="" />
      <EmptyStateText>
        <EmptyStateTitle>{title}</EmptyStateTitle>
        <EmptyStateDescription>
          {lines.map(line => <span key={line}>{line}</span>)}
        </EmptyStateDescription>
      </EmptyStateText>
      {action}
    </EmptyStateBox>
  </EmptyStateScroll>
))

EmptyState.displayName = 'EmptyState'

type EmptyStateTryAgainButtonProps = {
  disabled?: boolean
  onClick: () => void
} & TestableProps

export const EmptyStateTryAgainButton: FC<EmptyStateTryAgainButtonProps> = ({
  disabled,
  onClick,
  'data-testid': dataTestId,
}) => (
  <Button variant="contained" disabled={disabled} onClick={onClick} data-testid={dataTestId}>
    Try Again
  </Button>
)

EmptyStateTryAgainButton.displayName = 'EmptyStateTryAgainButton'

const EmptyStateScroll = styled(Box)({
  height: '100%',
  overflowY: 'auto',
})

// A state shorter than the content area is centered in it, and a taller one scrolls with a gap below the action
const EmptyStateBox = styled(Box)(({ theme }) => ({
  minHeight: '100%',
  padding: theme.spacing(3, 0),
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: theme.spacing(1),
}))

const EmptyStateIllustration = styled('img')({
  width: '100%',
  maxHeight: 300,
  objectFit: 'contain',
})

const EmptyStateText = styled(Box)(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: theme.spacing(1),
  textAlign: 'center',
}))

// The theme has no 20 px medium variant, so the title sets the size and the weight on h5; ErrorPage and
// PackageRedirectPage set the same size on h5 for their titles
const EmptyStateTitle = styled(Box)(({ theme }) => ({
  ...theme.typography.h5,
  fontSize: 20,
  fontWeight: 500,
}))

const EmptyStateDescription = styled(Box)(({ theme }) => ({
  ...theme.typography.h6,
  display: 'flex',
  flexDirection: 'column',
  lineHeight: '22px',
  color: theme.palette.text.secondary,
}))
