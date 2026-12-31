import type { FC, HTMLAttributes } from 'react'

import { VersionErrorIndicator } from '@netcracker/qubership-apihub-ui-shared/components/ErrorIndicators/VersionErrorIndicator'
import { OptionItem } from '@netcracker/qubership-apihub-ui-shared/components/OptionItem'
import { agent } from '@netcracker/qubership-apihub-ui-shared/utils/version-info'

import type { VersionKey } from '@agents/entities/keys'
import { getPreviousVersionOptionLabel } from '@agents/entities/snapshots'
import type { BaselineVersionFlags } from './baselineOptions'

type BaselineVersionOptionItemProps = {
  props: HTMLAttributes<HTMLLIElement>
  versionKey: VersionKey
  flags: BaselineVersionFlags | undefined
}

export const BaselineVersionOptionItem: FC<BaselineVersionOptionItemProps> = ({ props, versionKey, flags }) => (
  <OptionItem
    props={props}
    title={getPreviousVersionOptionLabel(versionKey)}
    indicator={flags && (
      <VersionErrorIndicator
        app={agent}
        versionKey={versionKey}
        hasErrors={flags.hasErrors}
        changelogHasErrors={flags.changelogHasErrors}
        apiProcessorVersion={flags.apiProcessorVersion}
        fontSize="extra-small"
        showTooltip={false}
      />
    )}
  />
)

BaselineVersionOptionItem.displayName = 'BaselineVersionOptionItem'
