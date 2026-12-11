import { type FC, Fragment, memo } from 'react'

import {
  type JavaApiTypeKind,
  JavaApiTypeKinds,
} from '@netcracker/qubership-apihub-next-data-model/model/javaapi/tree/node-value'

import { X_AXIS_PADDING_ROWS } from '@apihub/components/shared-styles/tailwind-classnames'
import { cn } from '@apihub/utils/common/cn'
import {
  JAVA_API_HIERARCHY_LABEL_EXTENDS,
  JAVA_API_HIERARCHY_LABEL_INTERFACES,
  JAVA_API_HIERARCHY_LABEL_SUPERINTERFACES,
} from './consts'
import { TypeReference } from './TypeReference'

type ClassHierarchyProps = {
  typeKind: JavaApiTypeKind
  superclass?: string
  interfaces?: readonly string[]
}

export const ClassHierarchy: FC<ClassHierarchyProps> = memo<ClassHierarchyProps>(({ typeKind, superclass, interfaces }) => {
  const normalizedSuperclass = superclass?.trim() ? superclass : undefined
  const normalizedInterfaces = [...new Set((interfaces ?? []).filter(iface => iface.trim().length > 0))]

  if (!normalizedSuperclass && normalizedInterfaces.length === 0) {
    return null
  }
  const interfacesLabel = typeKind === JavaApiTypeKinds.INTERFACE
    ? JAVA_API_HIERARCHY_LABEL_SUPERINTERFACES
    : JAVA_API_HIERARCHY_LABEL_INTERFACES

  return (
    <div
      data-testid="java-class-hierarchy"
      className={cn(`java-class-hierarchy flex flex-col gap-1 ${X_AXIS_PADDING_ROWS}`)}
    >
      {normalizedSuperclass && (
        <div data-testid="java-class-extends" className={cn('java-class-hierarchy-row flex items-baseline gap-2 min-w-0')}>
          <span className={cn('java-class-hierarchy-label')}>{JAVA_API_HIERARCHY_LABEL_EXTENDS}:</span>
          <span className={cn('java-class-hierarchy-values min-w-0')}><TypeReference type={normalizedSuperclass} /></span>
        </div>
      )}
      {normalizedInterfaces.length > 0 && (
        <div data-testid="java-class-interfaces" className={cn('java-class-hierarchy-row flex items-baseline gap-2 min-w-0')}>
          <span className={cn('java-class-hierarchy-label')}>{interfacesLabel}:</span>
          <span className={cn('java-class-hierarchy-values min-w-0')}>
            {normalizedInterfaces.map((iface, index) => (
              <Fragment key={iface}>{index > 0 && ', '}<TypeReference type={iface} /></Fragment>
            ))}
          </span>
        </div>
      )}
    </div>
  )
})
