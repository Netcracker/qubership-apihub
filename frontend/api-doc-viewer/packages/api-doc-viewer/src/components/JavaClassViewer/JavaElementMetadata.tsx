import { type FC, memo } from 'react'

import type { JavaApiModifier } from '@netcracker/qubership-apihub-next-data-model'

import { cn } from '@apihub/utils/common/cn'
import { AMBER_TAG_COLOR_SCHEMA, DEPRECATED_TAG } from '../../consts/tags'
import { UxBadge } from '../kit/ux/UxBadge/UxBadge'

type JavaElementMetadataProps = {
  modifiers?: readonly JavaApiModifier[]
  deprecated?: boolean
  testId?: string
}

export const JavaElementMetadata: FC<JavaElementMetadataProps> = memo<JavaElementMetadataProps>(({
  modifiers,
  deprecated,
  testId = 'java-element-metadata',
}) => {
  if (!modifiers?.length && !deprecated) {
    return null
  }

  return (
    <div className={cn('flex flex-wrap items-center gap-1.5')} data-testid={testId}>
      {modifiers?.map(modifier => <UxBadge key={modifier} text={modifier} />)}
      {deprecated && <UxBadge text={DEPRECATED_TAG} colorSchema={AMBER_TAG_COLOR_SCHEMA} />}
    </div>
  )
})
