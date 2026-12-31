import { Box, Link, styled, Typography } from '@mui/material'
import { type FC, memo } from 'react'
import { NavLink, type Path } from 'react-router'

import { JavaElementIcon } from '@netcracker/qubership-apihub-api-doc-viewer'
import { DeprecatedBadge } from '@netcracker/qubership-apihub-ui-shared/components/Operations/DeprecatedBadge'
import { OverflowTooltip } from '@netcracker/qubership-apihub-ui-shared/components/OverflowTooltip'

import type { JavaModifier } from '@portal/entities/libraries'

import { JavaModifierChip } from './JavaModifierChip'
import { JavaPackageChip } from './JavaPackageChip'
import type { LibraryClassListItem } from './libraryClassListItem'
import { splitLibraryClassName } from './libraryClassPresentation'

type JavaClassTitleWithMetaProps = Readonly<{
  javaClass: Pick<
    LibraryClassListItem,
    'className' | 'deprecated' | 'displayName' | 'modifiers' | 'packageName' | 'typeKind'
  >
  link?: Partial<Path>
  onLinkClick?: () => void
  onlyTitle?: boolean
}>

export const JavaClassTitleWithMeta: FC<JavaClassTitleWithMetaProps> = memo<JavaClassTitleWithMetaProps>((
  { javaClass, link, onLinkClick, onlyTitle = false },
) => {
  const { className, deprecated, displayName, modifiers, packageName, typeKind } = javaClass
  const { displayName: canonicalName, packageName: binaryPackage } = splitLibraryClassName(className)
  const qualifiedName = binaryPackage ? `${binaryPackage}.${canonicalName}` : canonicalName

  return (
    <TitleColumn>
      <TitleRow>
        <JavaElementIcon kind={typeKind} />
        <OverflowTooltip title={qualifiedName}>
          {link
            ? (
              <Typography noWrap variant="subtitle1">
                <Link
                  component={NavLink}
                  to={link}
                  onClick={(event) => {
                    event.stopPropagation()
                    onLinkClick?.()
                  }}
                >
                  {displayName}
                </Link>
              </Typography>
            )
            : onlyTitle
            ? <PreviewTitle noWrap variant="h1">{displayName}</PreviewTitle>
            : <Typography noWrap variant="subtitle1">{displayName}</Typography>}
        </OverflowTooltip>
        {deprecated && <StyledDeprecatedBadge data-testid="JavaClassDeprecatedBadge" />}
      </TitleRow>
      {!onlyTitle && (
        <SubtitleRow data-testid="JavaClassSubtitle">
          {packageName && <PackageChip label={packageName} title={packageName} data-testid="JavaClassPackageChip" />}
          {!!modifiers?.length && (
            <OverflowTooltip title={modifiers.join(' ')}>
              <ModifiersRow>
                {modifiers.map((modifier: JavaModifier) => (
                  <JavaModifierChip key={modifier} label={modifier} data-testid="JavaClassModifierChip" />
                ))}
              </ModifiersRow>
            </OverflowTooltip>
          )}
        </SubtitleRow>
      )}
    </TitleColumn>
  )
})

JavaClassTitleWithMeta.displayName = 'JavaClassTitleWithMeta'

const TitleColumn = styled(Box)({
  display: 'flex',
  flexDirection: 'column',
  width: '100%',
  minWidth: 0,
})

const TitleRow = styled(Box)({
  display: 'flex',
  alignItems: 'center',
  minWidth: 0,
})

const StyledDeprecatedBadge = styled(DeprecatedBadge)(({ theme }) => ({
  marginLeft: theme.spacing(1),
  flexShrink: 0,
}))

// The preview header of the detailed view: the theme's 24px h1 in semi-bold, as the design asks (24px/600/32px)
const PreviewTitle = styled(Typography)({
  fontWeight: 600,
  lineHeight: '32px',
})

const SubtitleRow = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'nowrap',
  gap: theme.spacing(1),
  minHeight: theme.spacing(2.5),
  minWidth: 0,
  overflow: 'hidden',
}))

const PackageChip = styled(JavaPackageChip)({
  minWidth: 0,
  flexShrink: 1,
})

const ModifiersRow = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(0.5),
  maxWidth: '100%',
  minWidth: 0,
  flexShrink: 0,
  overflow: 'hidden',
}))
