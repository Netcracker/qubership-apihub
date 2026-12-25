import { FC, Fragment, useCallback, useMemo, memo } from 'react'

import { JavaApiRowDiffs } from '@netcracker/qubership-apihub-next-data-model/model/javaapi/tree/property-row-diffs'
import {
  JavaApiMemberKinds,
  JavaApiTypeKinds,
} from '@netcracker/qubership-apihub-next-data-model/model/javaapi/tree/node-value'
import { JavaApiTreeNode } from '@netcracker/qubership-apihub-next-data-model/model/javaapi/types/aliases'
import { JavaApiTreeNodeKinds } from '@netcracker/qubership-apihub-next-data-model/model/javaapi/types/node-kind'
import { JavaTypeNames } from '@netcracker/qubership-apihub-next-data-model/shared/javaapi/type-names'

import { cn } from '@apihub/utils/common/cn'
import { javaApiRowBackgroundClass } from '@apihub/utils/javaapi/node-level-diff'

import { DiffFloatingBadgeWrapper } from '../shared-components/DiffFloatingBadgeWrapper/DiffFloatingBadgeWrapper'
import { SubheaderValue } from '../shared-components/SubheaderValue/SubheaderValue'
import { TextValueVariant } from '../shared-components/TextValue/types'
import { TitleRow } from '../shared-components/TitleRow/TitleRow'
import { type TitleRowProps, TitleRowUsage } from '../shared-components/TitleRow/types'
import { ATTRIBUTE_PRECEDED_BY, WithPrecededByProps } from '../shared-components/WithPrecededByProps'
import { ChangeInfoRows } from './ChangeInfoRows'
import { JavaElementIcon } from './JavaElementIcon'
import { JavaElementMetadata } from './JavaElementMetadata'
import { TypeReference } from './TypeReference'

type MemberNodeViewerProps = WithPrecededByProps & {
  node: JavaApiTreeNode<typeof JavaApiTreeNodeKinds.MEMBER>
}

export const MemberNodeViewer: FC<MemberNodeViewerProps> = memo((props) => {
  const {
    node,
    [ATTRIBUTE_PRECEDED_BY]: precededBy,
  } = props
  const value = node.value()
  const { modifiers, deprecated, compatibility } = value ?? {}
  const hasMetadata = Boolean(modifiers?.length || deprecated)

  const metadataSubheader = useCallback<NonNullable<TitleRowProps['subheader']>>(() => (
    <JavaElementMetadata modifiers={modifiers} deprecated={deprecated} />
  ), [modifiers, deprecated])

  // `name(Type, Type)` with linked parameter types; a nested class row links to the class itself
  const titleContent = useCallback(() => {
    if (!value) {
      return null
    }
    const { memberKind, typeKind, signature, className, name, parameterTypes, type } = value
    const iconKind = memberKind === JavaApiMemberKinds.NESTED_CLASS
      ? typeKind ?? JavaApiTypeKinds.CLASS
      : memberKind
    return (
      <div className={cn('java-member-title flex flex-row items-center')} title={JavaTypeNames.toJavaCanonicalTypeName(signature)}>
        <JavaElementIcon kind={iconKind} />
        <span className={cn('java-member-signature')}>
          {className
            ? (
              <span>
                <TypeReference type={className} showIcon={false} />
              </span>
            )
            : <span>{name}</span>}
          {parameterTypes && (
            <span>
              (
              {parameterTypes.map((parameterType, position) => (
                <Fragment key={position}>
                  {position > 0 && ', '}
                  <TypeReference type={parameterType} />
                </Fragment>
              ))}
              )
            </span>
          )}
          {type && (
            <>
              <span className={cn('mr-2')} />
              <wbr />
              <SubheaderValue isVisible value={<TypeReference type={type} />} />
            </>
          )}
        </span>
      </div>
    )
  }, [value])

  // a changed element is highlighted like a DDL column: background by action, left line by severity
  const rowDiff = useMemo(() => JavaApiRowDiffs.takeRowDiff(node), [node])

  if (!value) {
    return null
  }
  const backgroundClass = javaApiRowBackgroundClass(rowDiff)
  return (
    <DiffFloatingBadgeWrapper diffType={rowDiff?.diffType} diffTypeCause={undefined}>
      <div
        data-testid="java-member-node-viewer"
        className={cn(`java-member-node-viewer flex flex-col property-table-entry w-full ${backgroundClass}`.trim())}
      >
        <TitleRow
          data-precededby={precededBy}
          titleContent={titleContent}
          subheader={hasMetadata ? metadataSubheader : undefined}
          expandable={false}
          expanded={true}
          variant={TextValueVariant.body2}
          usage={TitleRowUsage.PropertyTableEntry}
        />
        <ChangeInfoRows compatibility={compatibility} />
      </div>
    </DiffFloatingBadgeWrapper>
  )
})
MemberNodeViewer.displayName = 'MemberNodeViewer'
