import { type FC, memo } from 'react'

import { CustomChip, type CustomChipProps } from '@netcracker/qubership-apihub-ui-shared/components/CustomChip'
import { DDL_SCHEMA_CHIP_COLOR } from '@netcracker/qubership-apihub-ui-shared/components/Ddl/DdlSchemaChip'
import {
  mergeChipSx,
  semanticChipSx,
} from '@netcracker/qubership-apihub-ui-shared/components/semantic-chip-styles'

export type JavaPackageChipProps = Omit<CustomChipProps, 'value' | 'color'>

export const JavaPackageChip: FC<JavaPackageChipProps> = memo<JavaPackageChipProps>(({ sx, ...props }) => (
  <CustomChip
    {...props}
    value="javaPackage"
    sx={mergeChipSx(semanticChipSx(DDL_SCHEMA_CHIP_COLOR), sx)}
  />
))
JavaPackageChip.displayName = 'JavaPackageChip'
