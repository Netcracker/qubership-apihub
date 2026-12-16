import { type FC, memo, useCallback, useMemo } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'

import { NavigationMenu, type SidebarMenu } from '@netcracker/qubership-apihub-ui-shared/components/NavigationMenu'
import { useActiveTabs } from '@netcracker/qubership-apihub-ui-shared/hooks/pathparams/useActiveTabs'
import { ApiIcon } from '@netcracker/qubership-apihub-ui-shared/icons/ApiIcon'
import { ComparisonIcon } from '@netcracker/qubership-apihub-ui-shared/icons/ComparisonIcon'
import { ServicesIcon } from '@netcracker/qubership-apihub-ui-shared/icons/ServicesIcon'

import { usePortalPageSettingsContext } from '@portal/routes/PortalPageSettingsProvider'
import { API_CHANGES_NO_PREVIOUS_VERSION_TOOLTIP } from '@portal/routes/root/PortalPage/VersionPage/VersionTabApiTypes/buildVersionTabsApiTypesState'
import { API_CHANGES_PAGE, CONTRACTS_PAGE, OVERVIEW_PAGE } from '../../../../routes'
import { getLibraryVersionPath } from './libraryVersion'
import { PREVIOUS_LIBRARY_ID_SEARCH_PARAM, PREVIOUS_VERSION_SEARCH_PARAM } from './javaapi/javaApi'

type LibraryVersionNavigationMenuProps = Readonly<{
  // as in the package menu: a version without a previous version has no API changes
  apiChangesDisabled: boolean
}>

export const LibraryVersionNavigationMenu: FC<LibraryVersionNavigationMenuProps> = memo(({ apiChangesDisabled }) => {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { libraryId = '', versionId = '' } = useParams()
  const [currentMenuItem] = useActiveTabs()
  const { expandMainMenu, toggleExpandMainMenu } = usePortalPageSettingsContext()
  const pagePathsMap = useMemo<Record<string, string>>(() => ({
    [OVERVIEW_PAGE]: getLibraryVersionPath(libraryId, versionId),
    [CONTRACTS_PAGE]: getLibraryVersionPath(libraryId, versionId, CONTRACTS_PAGE),
    [API_CHANGES_PAGE]: getLibraryVersionPath(libraryId, versionId, API_CHANGES_PAGE),
  }), [libraryId, versionId])
  const navigateAndSelect = useCallback((menuItemId: string): void => {
    const pathToNavigate = pagePathsMap[menuItemId]
    const comparisonParams = new URLSearchParams()
    for (const param of [PREVIOUS_LIBRARY_ID_SEARCH_PARAM, PREVIOUS_VERSION_SEARCH_PARAM]) {
      const value = searchParams.get(param)
      if (value !== null) {
        comparisonParams.set(param, value)
      }
    }
    pathToNavigate && navigate({ pathname: pathToNavigate, search: comparisonParams.toString() })
  }, [navigate, pagePathsMap, searchParams])
  const sidebarMenuItems = useMemo((): SidebarMenu[] => [
    {
      id: OVERVIEW_PAGE,
      title: 'Overview',
      tooltip: 'Overview',
      icon: <ServicesIcon />,
      'data-testid': 'OverviewButton',
    },
    {
      id: CONTRACTS_PAGE,
      title: 'API Reference',
      tooltip: 'API Reference',
      icon: <ApiIcon />,
      'data-testid': 'ContractsButton',
    },
    {
      id: API_CHANGES_PAGE,
      title: 'API Changes',
      tooltip: apiChangesDisabled ? API_CHANGES_NO_PREVIOUS_VERSION_TOOLTIP : 'API Changes',
      disabled: apiChangesDisabled,
      icon: <ComparisonIcon />,
      'data-testid': 'ApiChangesButton',
    },
  ], [apiChangesDisabled])

  return (
    <NavigationMenu
      open={expandMainMenu}
      setOpen={toggleExpandMainMenu}
      activeItem={currentMenuItem}
      sidebarMenuItems={sidebarMenuItems}
      onSelectItem={navigateAndSelect}
    />
  )
})
LibraryVersionNavigationMenu.displayName = 'LibraryVersionNavigationMenu'
