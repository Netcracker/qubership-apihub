import { FC, useCallback, useMemo, memo } from 'react'

import { JavaApiRowDiffs } from '@netcracker/qubership-apihub-next-data-model/model/javaapi/tree/property-row-diffs'
import { JavaApiTreeNode } from '@netcracker/qubership-apihub-next-data-model/model/javaapi/types/aliases'
import { JavaApiTreeNodeKinds } from '@netcracker/qubership-apihub-next-data-model/model/javaapi/types/node-kind'

import { cn } from '@apihub/utils/common/cn'
import { X_AXIS_PADDING_ROWS } from '@apihub/components/shared-styles/tailwind-classnames'
import { javaApiRowBackgroundClass } from '@apihub/utils/javaapi/node-level-diff'
import { hasChangeInfoContent } from '@apihub/utils/javaapi/has-change-info-content'
import { getJavaApiChildNodes, isJavaApiSectionNode } from '@apihub/utils/javaapi/node-type-checkers'

import { DiffFloatingBadgeWrapper } from '../shared-components/DiffFloatingBadgeWrapper/DiffFloatingBadgeWrapper'
import { SubheaderValue } from '../shared-components/SubheaderValue/SubheaderValue'
import { TextValueVariant } from '../shared-components/TextValue/types'
import { TitleRow } from '../shared-components/TitleRow/TitleRow'
import {
  ATTRIBUTE_PRECEDED_BY,
  getPropertyTableHeaderPrecededBy,
  PrecededBy,
  WithPrecededByProps,
} from '../shared-components/WithPrecededByProps'
import { ChangeInfoRows } from './ChangeInfoRows'
import { ClassHierarchy } from './ClassHierarchy'
import { JAVA_API_TYPE_KIND_TITLES } from './consts'
import { JavaElementIcon } from './JavaElementIcon'
import { JavaElementMetadata } from './JavaElementMetadata'
import { SectionNodeViewer } from './SectionNodeViewer'
import { TypeReference } from './TypeReference'

type ClassNodeViewerProps = WithPrecededByProps & {
  node: JavaApiTreeNode<typeof JavaApiTreeNodeKinds.CLASS>
  noHeading?: boolean
}

export const ClassNodeViewer: FC<ClassNodeViewerProps> = memo((props) => {
  const { node, noHeading = false, [ATTRIBUTE_PRECEDED_BY]: precededBy = PrecededBy.ROOT } = props
  const value = node.value()
  const sectionNodes = getJavaApiChildNodes(node).filter(isJavaApiSectionNode)

  const titleContent = useCallback(() => (
    <div className={cn('java-class-title flex flex-row items-center')}>
      {value && <JavaElementIcon kind={value.typeKind} />}
      <span className={cn('min-w-0')}>{value?.displayName}</span>
    </div>
  ), [value])

  const subheader = useCallback(() => (
    <div className={cn('flex flex-wrap items-center gap-2')}>
      {value && <SubheaderValue isVisible value={JAVA_API_TYPE_KIND_TITLES[value.typeKind]} />}
      {value?.deprecated && <JavaElementMetadata deprecated={value.deprecated} testId="java-class-deprecated" />}
    </div>
  ), [value])

  // the class row is highlighted the same way as its members
  const rowDiff = useMemo(() => JavaApiRowDiffs.takeRowDiff(node), [node])

  if (!value) {
    return null
  }
  const headerPrecededBy = getPropertyTableHeaderPrecededBy(noHeading)

  const hasHierarchy = !!value.superclass?.trim() || !!value.interfaces?.some(type => type.trim())
  const hasChangeInfo = hasChangeInfoContent(value.compatibility)
  const hasHeader = !noHeading || !!value.packageName || !!value.enclosingClassName
    || !!value.modifiers?.length || hasHierarchy || hasChangeInfo
  const backgroundClass = javaApiRowBackgroundClass(rowDiff)
  return (
    <div data-testid="java-class-node-viewer" className={cn('flex flex-col')}>
      {hasHeader && (
        <DiffFloatingBadgeWrapper diffType={rowDiff?.diffType} diffTypeCause={undefined}>
          <div className={cn(`java-class-header flex flex-col w-full ${backgroundClass}`.trim())}>
            {!noHeading && (
              <TitleRow
                data-precededby={precededBy}
                titleContent={titleContent}
                subheader={subheader}
                expandable={false}
                expanded={true}
                variant={TextValueVariant.h1}
              />
            )}
            {(value.packageName || value.enclosingClassName) && (
              <div
                data-precededby={headerPrecededBy}
                className={cn(`property-table-subheader-row flex h-full ${X_AXIS_PADDING_ROWS}`)}
              >
                <span className={cn('property-table-subheader')}>
                  {value.packageName}
                  {value.enclosingClassName && (
                    <>
                      {value.packageName ? ' · enclosed in ' : 'enclosed in '}
                      <TypeReference type={value.enclosingClassName} />
                    </>
                  )}
                </span>
              </div>
            )}
            {value.modifiers && value.modifiers.length > 0 && (
              <div className={cn(`java-class-modifiers-row flex flex-wrap items-center ${X_AXIS_PADDING_ROWS}`)}>
                <JavaElementMetadata modifiers={value.modifiers} testId="java-class-modifiers" />
              </div>
            )}
            <ClassHierarchy typeKind={value.typeKind} superclass={value.superclass} interfaces={value.interfaces} />
            {hasChangeInfo && (
              <div className={cn(`property-table-entry ${X_AXIS_PADDING_ROWS}`)}>
                <ChangeInfoRows
                  data-precededby={PrecededBy.PROPERTY_TABLE_SUBHEADER_ROW}
                  compatibility={value.compatibility}
                />
              </div>
            )}
          </div>
        </DiffFloatingBadgeWrapper>
      )}
      {sectionNodes.map(sectionNode => (
        <SectionNodeViewer
          key={sectionNode.id}
          data-precededby={PrecededBy.PROPERTY_TABLE_SUBHEADER_ROW}
          node={sectionNode}
        />
      ))}
    </div>
  )
})
ClassNodeViewer.displayName = 'ClassNodeViewer'
