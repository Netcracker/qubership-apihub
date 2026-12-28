import { type FC, memo, useCallback } from 'react'

import type { JavaApiCompatibility } from '@netcracker/qubership-apihub-next-data-model/model/javaapi/tree/node-value'
import { JavaApiRowDiffs } from '@netcracker/qubership-apihub-next-data-model/model/javaapi/tree/property-row-diffs'

import { cn } from '@apihub/utils/common/cn'
import { AdditionalInfoPiece } from '@apihub/components/shared-components/AdditionalInfoPiece/AdditionalInfoPiece'
import { AdditionalInfoRow } from '@apihub/components/shared-components/AdditionalInfoRow/AdditionalInfoRow'
import { AdditionalInfoRowUsage } from '@apihub/components/shared-components/AdditionalInfoRow/types'
import { DEFAULT_LONG_TEXT_COLOR } from '../shared-components/TextRow/consts'
import { TextRow } from '../shared-components/TextRow/TextRow'
import { TextRowUsage } from '../shared-components/TextRow/types'
import { TextValueVariant } from '../shared-components/TextValue/types'
import { PrecededBy } from '../shared-components/WithPrecededByProps'
import {
  ADDITIONAL_INFO_LABEL_BINARY_COMPATIBLE,
  ADDITIONAL_INFO_LABEL_CHANGES,
  ADDITIONAL_INFO_LABEL_SEMVER,
  ADDITIONAL_INFO_LABEL_SOURCE_COMPATIBLE,
} from './consts'

type ChangeInfoRowsProps = {
  compatibility?: JavaApiCompatibility
}

// The jdiff details, change codes, and compatibility flags of a changed element, laid out like the
// description and properties of a DDL column. An api-report compares a jar with itself, so its
// unchanged elements render nothing.
export const ChangeInfoRows: FC<ChangeInfoRowsProps> = memo(({ compatibility }) => {
  const { details, changeTypes, binaryCompatible, sourceCompatible, semver } = compatibility ?? {}

  const changesSubheader = useCallback(() => (
    <div className={cn('flex flex-wrap items-center gap-2')}>
      {changeTypes?.map((changeType, index) => (
        <AdditionalInfoPiece key={`${changeType}-${index}`} isVisible={true} value={changeType} />
      ))}
    </div>
  ), [changeTypes])
  const binaryCompatibleSubheader = useCallback(
    () => <AdditionalInfoPiece isVisible={true} value={`${binaryCompatible}`} />,
    [binaryCompatible],
  )
  const sourceCompatibleSubheader = useCallback(
    () => <AdditionalInfoPiece isVisible={true} value={`${sourceCompatible}`} />,
    [sourceCompatible],
  )
  const semverSubheader = useCallback(
    () => <AdditionalInfoPiece isVisible={true} value={semver ?? ''} />,
    [semver],
  )

  if (!JavaApiRowDiffs.hasChangeInfoContent(compatibility)) {
    return null
  }
  const hasDetails = !!details
  const hasChangeTypes = (changeTypes?.length ?? 0) > 0
  const hasBinaryCompatible = binaryCompatible !== undefined
  const hasSourceCompatible = sourceCompatible !== undefined
  return (
    <>
      {hasDetails && (
        <TextRow
          data-precededby={PrecededBy.PROPERTY_TABLE_ROW}
          value={details}
          variant={TextValueVariant.body2}
          textFontWeight="normal"
          textColor={DEFAULT_LONG_TEXT_COLOR}
          usage={TextRowUsage.PropertyTableEntry}
        />
      )}
      {hasChangeTypes && (
        <AdditionalInfoRow
          usage={AdditionalInfoRowUsage.PropertyTableEntry}
          data-precededby={PrecededBy.PROPERTY_TABLE_ROW}
          label={ADDITIONAL_INFO_LABEL_CHANGES}
          subheader={changesSubheader}
        />
      )}
      {hasBinaryCompatible && (
        <AdditionalInfoRow
          usage={AdditionalInfoRowUsage.PropertyTableEntry}
          data-precededby={PrecededBy.PROPERTY_TABLE_ROW}
          label={ADDITIONAL_INFO_LABEL_BINARY_COMPATIBLE}
          subheader={binaryCompatibleSubheader}
        />
      )}
      {hasSourceCompatible && (
        <AdditionalInfoRow
          usage={AdditionalInfoRowUsage.PropertyTableEntry}
          data-precededby={PrecededBy.PROPERTY_TABLE_ROW}
          label={ADDITIONAL_INFO_LABEL_SOURCE_COMPATIBLE}
          subheader={sourceCompatibleSubheader}
        />
      )}
      {!!semver && (
        <AdditionalInfoRow
          usage={AdditionalInfoRowUsage.PropertyTableEntry}
          data-precededby={PrecededBy.PROPERTY_TABLE_ROW}
          label={ADDITIONAL_INFO_LABEL_SEMVER}
          subheader={semverSubheader}
        />
      )}
    </>
  )
})
