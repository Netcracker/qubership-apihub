import type { FC } from 'react'
import { memo } from 'react'
import 'github-markdown-css/github-markdown-light.css'
import { Box } from '@mui/material'
import type { Document } from '@portal/entities/documents'
import { OpenApiTableTree } from './OpenApiTableTree'
import { OpenApiOverview } from './OpenApiOverview'
import {
  useSelectedSubPage,
} from '@portal/routes/root/PortalPage/VersionPage/VersionDocumentsSubPage/SelectedSubPageProvider'
import { usePackageParamsWithRef } from '../../usePackageParamsWithRef'

export type OpenApiViewerProps = {
  value: Document
}

export const OpenApiViewer: FC<OpenApiViewerProps> = memo<OpenApiViewerProps>(({
  value: {
    slug,
    description,
    labels,
    info,
    externalDocs,
    operations,
  },
}) => {
  const selectedSubPage = useSelectedSubPage()
  const [packageKey, versionKey] = usePackageParamsWithRef()

  return (
    <Box
      height="100%"
      width="100%"
      overflow="hidden"
      pb={1}
    >
      {selectedSubPage === OVERVIEW_SUB_PAGE && (
        <OpenApiOverview
          description={description}
          labels={labels}
          info={info}
          externalDocs={externalDocs}
        />
      )}
      {selectedSubPage === OPERATIONS_SUB_PAGE && (
        <OpenApiTableTree
          // Documents from different packages in a dashboard can share a slug.
          // Serialize the tuple so delimiters within a field cannot make distinct documents share a key.
          key={JSON.stringify([packageKey, versionKey, slug])}
          documentSlug={slug}
          operations={operations}
        />
      )}
    </Box>
  )
})

export const OVERVIEW_SUB_PAGE = 'overview'
export const OPERATIONS_SUB_PAGE = 'operations'

export type DocumentsTabSubPageKey =
  | typeof OVERVIEW_SUB_PAGE
  | typeof OPERATIONS_SUB_PAGE

// const OVERVIEW_SUB_PAGE_NAME = 'Overview'
// const OPERATIONS_SUB_PAGE_NAME = 'Operations'
