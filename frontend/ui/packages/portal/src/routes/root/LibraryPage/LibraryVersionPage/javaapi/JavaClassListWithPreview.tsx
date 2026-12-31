import type { ResizeCallback } from 're-resizable'
import { type FC, memo, type ReactNode, useCallback } from 'react'
import type { Path } from 'react-router'

import { MetaClickableListWithPreview } from '@netcracker/qubership-apihub-ui-shared/components/MetaClickableListWithPreview'
import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

import { JAVA_CLASSES_EMPTY_MESSAGE } from './javaApi'
import { JavaClassPreview } from './JavaClassPreview'
import { RowTitleBox } from './JavaClassStyled'
import { JavaClassTitleWithMeta } from './JavaClassTitleWithMeta'
import { useJavaClassNavigationLinkBuilder } from './useJavaClassNavigationLinkBuilder'
import { useSelectedJavaClass } from './useSelectedJavaClass'
import type { LibraryClassListItem } from './libraryClassListItem'

type JavaClassListWithPreviewProps =
  & Readonly<{
    classes: ReadonlyArray<LibraryClassListItem>
    fetchNextPage?: () => void
    hasNextPage?: boolean | undefined
    isNextPageFetching?: boolean
    prepareLinkFn: (javaClass: LibraryClassListItem) => Partial<Path>
    initialSize: number
    handleResize?: ResizeCallback
    maxPreviewWidth: number
  }>
  & ({ libraryId: Key; version: string; renderPreview?: never } | {
    renderPreview: (className: string) => ReactNode
    libraryId?: never
    version?: never
  })

export const JavaClassListWithPreview: FC<JavaClassListWithPreviewProps> = memo<JavaClassListWithPreviewProps>(({
  renderPreview,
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
    (javaClass: LibraryClassListItem, link?: Partial<Path>) => (
      <RowTitleBox>
        <JavaClassTitleWithMeta javaClass={javaClass} link={link} />
      </RowTitleBox>
    ),
    [],
  )
  return (
    <MetaClickableListWithPreview<LibraryClassListItem>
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
      previewComponent={renderPreview ? selectedClassName && renderPreview(selectedClassName) : (
        <JavaClassPreview
          libraryId={libraryId}
          version={version}
          className={selectedClassName}
          javaClass={selectedClass}
          navigationLinkBuilder={navigationLinkBuilder}
          maxWidthHeaderToolbar={initialSize}
        />
      )}
    />
  )
})
JavaClassListWithPreview.displayName = 'JavaClassListWithPreview'

function getClassKey(javaClass: LibraryClassListItem): string {
  return javaClass.className
}
