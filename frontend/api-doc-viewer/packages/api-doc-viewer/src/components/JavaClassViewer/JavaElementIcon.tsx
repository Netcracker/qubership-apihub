import { cn } from '@apihub/utils/common/cn'
import {
  type JavaApiMemberKind,
  type JavaApiTypeKind,
} from '@netcracker/qubership-apihub-next-data-model/model/javaapi/tree/node-value'
import { FC, memo } from 'react'
import { JAVA_API_MEMBER_KIND_TITLES, JAVA_API_TYPE_KIND_TITLES } from './consts'

export type JavaElementIconKind = JavaApiTypeKind | JavaApiMemberKind

type JavaElementIconProps = {
  kind: JavaElementIconKind
  size?: 'default' | 'compact'
}

const ICONS: Record<JavaElementIconKind, { letter: string; iconClass: string; title: string }> = {
  CLASS: { letter: 'C', iconClass: 'java-element-icon-class', title: JAVA_API_TYPE_KIND_TITLES.CLASS },
  INTERFACE: { letter: 'I', iconClass: 'java-element-icon-interface', title: JAVA_API_TYPE_KIND_TITLES.INTERFACE },
  ENUM: { letter: 'E', iconClass: 'java-element-icon-enum', title: JAVA_API_TYPE_KIND_TITLES.ENUM },
  ANNOTATION: { letter: '@', iconClass: 'java-element-icon-annotation', title: JAVA_API_TYPE_KIND_TITLES.ANNOTATION },
  RECORD: { letter: 'R', iconClass: 'java-element-icon-record', title: JAVA_API_TYPE_KIND_TITLES.RECORD },
  NESTED_CLASS: { letter: 'C', iconClass: 'java-element-icon-class', title: JAVA_API_MEMBER_KIND_TITLES.NESTED_CLASS },
  ENUM_CONSTANT: { letter: 'e', iconClass: 'java-element-icon-enum', title: JAVA_API_MEMBER_KIND_TITLES.ENUM_CONSTANT },
  FIELD: { letter: 'f', iconClass: 'java-element-icon-field', title: JAVA_API_MEMBER_KIND_TITLES.FIELD },
  CONSTRUCTOR: { letter: 'c', iconClass: 'java-element-icon-method', title: JAVA_API_MEMBER_KIND_TITLES.CONSTRUCTOR },
  METHOD: { letter: 'm', iconClass: 'java-element-icon-method', title: JAVA_API_MEMBER_KIND_TITLES.METHOD },
}

export const JavaElementIcon: FC<JavaElementIconProps> = memo(({
  kind,
  size = 'default',
}) => {
  const icon = ICONS[kind]
  return (
    <span
      className={cn(`java-element-icon ${icon.iconClass}`, size === 'compact' && 'java-element-icon-compact')}
      title={icon.title}
      data-testid="java-element-icon"
    >
      {icon.letter}
    </span>
  )
})
