import type { Path } from 'react-router'
import type { ResizeCallback } from 're-resizable'
import { type FC, memo, useCallback } from 'react'

import type { JavaApiClassListItem } from '@netcracker/qubership-apihub-api-doc-viewer'
import { MetaClickableListWithPreview } from '@netcracker/qubership-apihub-ui-shared/components/MetaClickableListWithPreview'
import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

import { JAVA_CLASSES_EMPTY_MESSAGE } from './javaApi'
import { JavaClassPreview } from './JavaClassPreview'
import { RowTitleBox } from './JavaClassStyled'
import { JavaClassTitleWithMeta } from './JavaClassTitleWithMeta'
import { useJavaClassNavigationLinkBuilder } from './useJavaClassNavigationLinkBuilder'
import { useSelectedJavaClass } from './useSelectedJavaClass'

type JavaClassListWithPreviewProps = Readonly<{
  libraryId: Key
  version: string
  classes: ReadonlyArray<JavaApiClassListItem>
  fetchNextPage: () => void
  hasNextPage: boolean | undefined
  isNextPageFetching: boolean
  prepareLinkFn: (javaClass: JavaApiClassListItem) => Partial<Path>
  initialSize: number
  handleResize: ResizeCallback
  maxPreviewWidth: number
}>

export const JavaClassListWithPreview: FC<JavaClassListWithPreviewProps> = memo<JavaClassListWithPreviewProps>(({
  libraryId,
  version,
  classes,
  fetchNextPage,
  hasNextPage,
  isNextPageFetching,
  prepareLinkFn,
  initialSize,
  handleResize,
  maxPreviewWidth,
}) => {
  const [selectedClassName, selectClass] = useSelectedJavaClass(classes)
  const selectedClass = classes.find(({ className }) => className === selectedClassName)
  const navigationLinkBuilder = useJavaClassNavigationLinkBuilder()
  const renderTitle = useCallback(
    (javaClass: JavaApiClassListItem, link?: Partial<Path>) => (
      <RowTitleBox>
        <JavaClassTitleWithMeta javaClass={javaClass} link={link} />
      </RowTitleBox>
    ),
    [],
  )
  return (
    <MetaClickableListWithPreview<JavaApiClassListItem>
      clampListToNavigationWidth
      items={classes}
      fetchNextPage={fetchNextPage}
      hasNextPage={hasNextPage}
      isNextPageFetching={isNextPageFetching}
      getItemKey={getClassKey}
      renderTitle={renderTitle}
      prepareLinkFn={prepareLinkFn}
      onRowClick={selectClass}
      selectedItemKey={selectedClassName}
      initialSize={initialSize}
      handleResize={handleResize}
      maxWidth={maxPreviewWidth}
      emptyMessage={JAVA_CLASSES_EMPTY_MESSAGE}
      previewComponent={
        <JavaClassPreview
          libraryId={libraryId}
          version={version}
          className={selectedClassName}
          javaClass={selectedClass}
          navigationLinkBuilder={navigationLinkBuilder}
          maxWidthHeaderToolbar={initialSize}
        />
      }
    />
  )
})
JavaClassListWithPreview.displayName = 'JavaClassListWithPreview'

function getClassKey(javaClass: JavaApiClassListItem): string {
  return javaClass.className
}
