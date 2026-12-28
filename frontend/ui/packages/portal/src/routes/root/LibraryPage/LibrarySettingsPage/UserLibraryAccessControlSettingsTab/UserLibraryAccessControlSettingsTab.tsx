import type { FC } from 'react'

import { CatalogAccessControl } from '@portal/routes/root/catalog/CatalogAccessControl'

import type { LibrarySettingsTabProps } from '../library-settings'

export const UserLibraryAccessControlSettingsTab: FC<LibrarySettingsTabProps> = ({ library }) => (
  <CatalogAccessControl
    catalogItemId={library.libraryId}
    permissions={library.permissions}
    kind="library"
    data-testid="UserLibraryAccessControlSettingsTab"
  />
)
UserLibraryAccessControlSettingsTab.displayName = 'UserLibraryAccessControlSettingsTab'
