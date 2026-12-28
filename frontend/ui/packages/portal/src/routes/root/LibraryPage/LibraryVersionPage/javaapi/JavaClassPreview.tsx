import type { FC } from 'react'

import type { JavaApiNavigationLinkBuilder } from '@netcracker/qubership-apihub-api-doc-viewer'
import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

import { useLibraryJavaClass } from '../useLibraryJavaClass'
import { JavaClassPreviewContent } from './JavaClassPreviewContent'
import type { LibraryClassListItem } from './libraryClassListItem'

type JavaClassPreviewProps = Readonly<{
  libraryId: Key
  version: string
  className: string | undefined
  javaClass: LibraryClassListItem | undefined
  navigationLinkBuilder: JavaApiNavigationLinkBuilder
  maxWidthHeaderToolbar: number
}>

export const JavaClassPreview: FC<JavaClassPreviewProps> = ({ libraryId, version, ...props }) => {
  const result = useLibraryJavaClass(libraryId, version, props.className ?? '', 'report')
  return <JavaClassPreviewContent {...props} {...result} />
}
JavaClassPreview.displayName = 'JavaClassPreview'
