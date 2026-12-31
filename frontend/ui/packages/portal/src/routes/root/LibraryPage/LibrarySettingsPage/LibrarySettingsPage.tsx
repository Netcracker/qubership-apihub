import { createContext, type FC, memo, useContext } from 'react'
import { Navigate, useParams } from 'react-router'

import { useDocumentTitle } from '@netcracker/qubership-apihub-ui-shared/hooks/common/useDocumentTitle'
import { ErrorPage } from '@netcracker/qubership-apihub-ui-shared/components/ErrorPage'
import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { PageLayout } from '@netcracker/qubership-apihub-ui-shared/components/PageLayout'
import { useActiveTabs } from '@netcracker/qubership-apihub-ui-shared/hooks/pathparams/useActiveTabs'

import { PAGE_TITLES } from '@portal/routes/pageTitles'
import { getLibrarySettingsPath } from '@portal/routes/root/LibraryPage/LibraryVersionPage/libraryVersion'
import { useLibrary } from '@portal/routes/root/useLibrary'
import {
  GENERAL_PAGE,
  USER_ACCESS_CONTROLS_PAGE,
  VERSIONS_PAGE,
} from '@portal/routes'

import type { LibrarySettingsPageRoute } from './library-settings'
import { LibrarySettingsBody } from './LibrarySettingsBody'
import { LibrarySettingsNavigation } from './LibrarySettingsNavigation'
import { LibrarySettingsToolbar } from './LibrarySettingsToolbar'

export const LibrarySettingsPage: FC = memo(() => {
  const [menuItem] = useActiveTabs()
  const { libraryId = '', '*': tab = '' } = useParams()
  const { library, isLoading, error } = useLibrary(libraryId)
  useDocumentTitle(PAGE_TITLES.librarySettings(library?.name))

  if (isLoading) {
    return <LoadingIndicator />
  }
  if (!library) {
    return (
      <ErrorPage
        title={error ? 'Unable to load library' : 'Library not found'}
        message={error?.message}
        homePath="/portal"
      />
    )
  }

  const settingsPath = getLibrarySettingsPath(libraryId)
  if (![GENERAL_PAGE, VERSIONS_PAGE, USER_ACCESS_CONTROLS_PAGE].includes(menuItem) ||
    tab.replace(/\/$/, '') !== menuItem) {
    return <Navigate to={`${settingsPath}/${GENERAL_PAGE}`} replace />
  }

  return (
    <ActiveTabContentContext.Provider value={menuItem as LibrarySettingsPageRoute}>
      <PageLayout
        data-testid="LibrarySettingsPage"
        toolbar={<LibrarySettingsToolbar library={library} />}
        navigation={<LibrarySettingsNavigation library={library} />}
        body={<LibrarySettingsBody library={library} />}
      />
    </ActiveTabContentContext.Provider>
  )
})
LibrarySettingsPage.displayName = 'LibrarySettingsPage'

const ActiveTabContentContext = createContext<LibrarySettingsPageRoute>()

export function useActiveTabContentContext(): LibrarySettingsPageRoute {
  return useContext(ActiveTabContentContext)
}
