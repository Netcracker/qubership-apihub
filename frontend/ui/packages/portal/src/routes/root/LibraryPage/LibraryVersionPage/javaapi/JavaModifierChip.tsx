import { styled } from '@mui/material'
import { type FC, memo } from 'react'

import { CustomChip, type CustomChipProps } from '@netcracker/qubership-apihub-ui-shared/components/CustomChip'

type JavaModifierChipProps = Omit<CustomChipProps, 'value' | 'color'>

export const JavaModifierChip: FC<JavaModifierChipProps> = memo<JavaModifierChipProps>(({
  isExtraSmall = true,
  sx,
  ...props
}) => (
  <ModifierChip
    {...props}
    value="javaModifier"
    isExtraSmall={isExtraSmall}
    sx={sx}
  />
))
JavaModifierChip.displayName = 'JavaModifierChip'

const ModifierChip = styled(CustomChip)(({ theme }) => ({
  backgroundColor: theme.palette.background.default,
  color: theme.palette.text.secondary,
  boxShadow: `inset 0 0 0 1px ${theme.palette.divider}`,
  flexShrink: 0,
}))
