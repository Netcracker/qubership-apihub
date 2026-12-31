import { Alert } from '@mui/material'
import { type FC, memo, useMemo, useState } from 'react'

import {
  type ClassKey,
  type JavaApiNavigationLinkBuilder,
  JavaClassViewer,
} from '@netcracker/qubership-apihub-api-doc-viewer'
import { DocViewerNavigationLink } from '@netcracker/qubership-apihub-ui-shared/components/DocViewerNavigationLink'
import { ContractPreviewPanel } from '@netcracker/qubership-apihub-ui-shared/components/ContractPreviewPanel'
import { JsonRawSpecView } from '@netcracker/qubership-apihub-ui-shared/components/SpecificationDialog/JsonRawSpecView'
import {
  DOC_SPEC_VIEW_MODE,
  RAW_SPEC_VIEW_MODE,
  type SpecViewMode,
} from '@netcracker/qubership-apihub-ui-shared/components/SpecViewToggler'
import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

import { useLibraryJavaClass } from '../useLibraryJavaClass'
import { ViewerBox, ViewerScrollBox } from './JavaClassStyled'
import { JavaClassTitleWithMeta } from './JavaClassTitleWithMeta'
import { JavaClassViewModeToggler } from './JavaClassViewModeToggler'
import { toLibraryClassListItems } from './libraryClassDocument'
import type { LibraryClassListItem } from './libraryClassListItem'

type JavaClassPreviewProps = Readonly<{
  libraryId: Key
  version: string
  className: string | undefined
  javaClass: LibraryClassListItem | undefined
  navigationLinkBuilder: JavaApiNavigationLinkBuilder
  maxWidthHeaderToolbar: number
}>

type JavaClassPreviewBodyProps = Readonly<
  & Pick<ReturnType<typeof useLibraryJavaClass>, 'data' | 'error'>
  & Pick<JavaClassPreviewProps, 'navigationLinkBuilder'>
  & {
    classKey: ClassKey | undefined
    viewMode: SpecViewMode
  }
>

export const JavaClassPreview: FC<JavaClassPreviewProps> = memo<JavaClassPreviewProps>(({
  libraryId,
  version,
  className,
  javaClass,
  navigationLinkBuilder,
  maxWidthHeaderToolbar,
}) => {
  const { data, isLoading, error } = useLibraryJavaClass(libraryId, version, className ?? '', 'report')
  const details = data?.raw.class
  const titleClass = useMemo(
    () => javaClass ?? (details ? toLibraryClassListItems([details])[0] : undefined),
    [javaClass, details],
  )
  const [viewMode, setViewMode] = useState<SpecViewMode>(DOC_SPEC_VIEW_MODE)
  const classKey = useMemo(() => (className ? { className } : undefined), [className])
  return (
    <ContractPreviewPanel
      title={titleClass && (
        <JavaClassTitleWithMeta
          onlyTitle
          javaClass={titleClass}
        />
      )}
      action={!isLoading && !error && data?.hasClass && (
        <JavaClassViewModeToggler mode={viewMode} onChange={setViewMode} />
      )}
      isLoading={!!className && isLoading}
      hasContent={!!className && (!!data || !!error)}
      maxWidthHeaderToolbar={maxWidthHeaderToolbar}
      data-testid="JavaClassPreview"
    >
      <JavaClassPreviewBody
        data={data}
        error={error}
        classKey={classKey}
        viewMode={viewMode}
        navigationLinkBuilder={navigationLinkBuilder}
      />
    </ContractPreviewPanel>
  )
})
JavaClassPreview.displayName = 'JavaClassPreview'

const JavaClassPreviewBody: FC<JavaClassPreviewBodyProps> = ({
  data,
  error,
  classKey,
  viewMode,
  navigationLinkBuilder,
}) => {
  if (error) {
    return <Alert severity="error">{error.message}</Alert>
  }
  if (data?.raw.class === null) {
    return <Alert severity="info">Java type not found.</Alert>
  }
  if (viewMode === RAW_SPEC_VIEW_MODE) {
    return <JsonRawSpecView data={data?.raw} />
  }
  if (!classKey || !data) {
    return null
  }
  return (
    <ViewerBox data-testid="JavaApiClassViewer">
      <ViewerScrollBox>
        <JavaClassViewer
          source={data.document}
          classKey={classKey}
          navigationLinkBuilder={navigationLinkBuilder}
          navigationLinkComponent={DocViewerNavigationLink}
          noHeading
        />
      </ViewerScrollBox>
    </ViewerBox>
  )
}
JavaClassPreviewBody.displayName = 'JavaClassPreviewBody'
