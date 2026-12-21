import type { FC } from 'react'
import { useParams } from 'react-router'
import { getLibraryActivityMessage } from './libraryActivityMessages'
import { CatalogActivityList } from '../../catalog/CatalogActivityList'

export const LibraryActivityTab: FC = () => {
  const { libraryId = '' } = useParams()
  return <CatalogActivityList catalogItemId={libraryId} kind="library" getMessage={getLibraryActivityMessage} />
}
LibraryActivityTab.displayName = 'LibraryActivityTab'
