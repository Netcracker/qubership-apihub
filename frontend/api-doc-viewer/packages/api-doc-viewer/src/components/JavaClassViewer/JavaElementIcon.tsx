import { type FC, memo } from 'react'

import { cn } from '@apihub/utils/common/cn'
import {
  JAVA_ELEMENT_ICONS,
  type JavaElementIconKind,
  type JavaElementIconSize,
} from '@apihub/utils/javaapi/element-icon-config'
import './styles/JavaElementIcon.css'

export type { JavaElementIconKind, JavaElementIconSize } from '@apihub/utils/javaapi/element-icon-config'

export type JavaElementIconProps = {
  kind: JavaElementIconKind
  size?: JavaElementIconSize
}

export const JavaElementIcon: FC<JavaElementIconProps> = memo(({
  kind,
  size = 'default',
}) => {
  const icon = JAVA_ELEMENT_ICONS[kind]
  return (
    <span
      role="img"
      aria-label={icon.title}
      className={cn(`java-element-icon ${icon.iconClass}`, size === 'compact' && 'java-element-icon-compact')}
      title={icon.title}
      data-testid="java-element-icon"
    >
      <span aria-hidden="true">{icon.letter}</span>
    </span>
  )
})
