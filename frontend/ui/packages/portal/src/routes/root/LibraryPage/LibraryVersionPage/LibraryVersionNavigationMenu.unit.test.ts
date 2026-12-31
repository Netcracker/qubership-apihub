import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { useNavigate, useParams, useSearchParams } from 'react-router'

import { NavigationMenu } from '@netcracker/qubership-apihub-ui-shared/components/NavigationMenu'
import { API_CHANGES_PAGE, CONTRACTS_PAGE, OVERVIEW_PAGE } from '@portal/routes'
import { LibraryVersionNavigationMenu } from './LibraryVersionNavigationMenu'
import { getLibraryVersionPath } from './libraryVersion'

jest.mock('react-router', () => ({
  ...jest.requireActual('react-router'), useNavigate: jest.fn(), useParams: jest.fn(), useSearchParams: jest.fn(),
}))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/NavigationMenu', () => ({ NavigationMenu: jest.fn(() => null) }))
jest.mock('@netcracker/qubership-apihub-ui-shared/hooks/pathparams/useActiveTabs', () => ({ useActiveTabs: () => ['overview'] }))
jest.mock('@portal/routes/PortalPageSettingsProvider', () => ({
  usePortalPageSettingsContext: () => ({ expandMainMenu: true, toggleExpandMainMenu: jest.fn() }),
}))

beforeEach(() => jest.clearAllMocks())

// Changing tabs preserves comparison parameters and drops the Java type filter.
test.each([OVERVIEW_PAGE, CONTRACTS_PAGE, API_CHANGES_PAGE])('preserves comparison when navigating to %s', tab => {
  const navigate = jest.fn()
  jest.mocked(useNavigate).mockReturnValue(navigate)
  jest.mocked(useParams).mockReturnValue({ libraryId: 'current', versionId: '2.0' })
  jest.mocked(useSearchParams).mockReturnValue([
    new URLSearchParams('previousLibraryId=other&previousVersion=1.0&javaType=CLASS'), jest.fn(),
  ])
  renderToStaticMarkup(createElement(LibraryVersionNavigationMenu, { apiChangesDisabled: false }))
  jest.mocked(NavigationMenu).mock.calls.at(-1)![0].onSelectItem(tab)
  expect(navigate).toHaveBeenCalledWith({
    pathname: tab === OVERVIEW_PAGE ? getLibraryVersionPath('current', '2.0') : getLibraryVersionPath('current', '2.0', tab),
    search: 'previousLibraryId=other&previousVersion=1.0',
  })
})
