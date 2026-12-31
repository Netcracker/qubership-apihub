import type { FC } from 'react'
import { useParams } from 'react-router'

import { CatalogActivityList } from '@portal/routes/root/catalog/CatalogActivityList'

import { getLibraryActivityMessage } from './libraryActivityMessages'

export const LibraryActivityTab: FC = () => {
  const { libraryId = '' } = useParams()
  return <CatalogActivityList catalogItemId={libraryId} kind="library" getMessage={getLibraryActivityMessage} />
}
LibraryActivityTab.displayName = 'LibraryActivityTab'
