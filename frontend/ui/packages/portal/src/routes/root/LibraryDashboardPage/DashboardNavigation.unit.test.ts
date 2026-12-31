import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import { API_CHANGES_PAGE, CONTRACTS_PAGE, OVERVIEW_PAGE } from '@portal/routes'

import { CatalogErrorCodes } from '../catalog/catalogErrorCodes'
import { resolveDashboardNavigationSection } from './DashboardNavigation'
import { resolveDashboardBodyState } from './LibraryDashboardPage'

jest.mock('@netcracker/qubership-apihub-ui-shared/components/ErrorPage', () => ({}))
jest.mock('../catalog/CatalogActivityList', () => ({}))
jest.mock('../LibraryPage/LibraryVersionPage/LibraryVersionNavigationMenu', () => ({}))
jest.mock('../PortalPage/VersionPage/VersionOverviewSubPage/OverviewNavigationItem', () => ({}))
jest.mock('./DashboardToolbar', () => ({}))

beforeEach(() => jest.clearAllMocks())

const dashboardPath = '/portal/library-dashboards/ws.d'

test.each([
  ['/activity', 'activity', OVERVIEW_PAGE],
  ['/activity/', 'activity', OVERVIEW_PAGE],
  ['/versions/1.0%401/classes/Foo/changes/', 'classes', API_CHANGES_PAGE],
  ['/versions/1.0%2Frc%401/classes/nested%2FFoo/changes/', 'classes', API_CHANGES_PAGE],
  ['/versions/1.0%401/changes/', 'changes', API_CHANGES_PAGE],
  ['/versions/1.0%401/classes/', 'classes', CONTRACTS_PAGE],
  ['/versions/1.0%401/classes/changes', 'classes', CONTRACTS_PAGE],
])('selects the navigation section and tab for %s', (path, section, activeTab) => {
  expect(resolveDashboardNavigationSection(dashboardPath + path)).toEqual({ section: section, activeTab: activeTab })
})

test.each([
  {
    pin: 'deleted@1',
    versionError: new HttpError('Revision unavailable', CatalogErrorCodes.REVISION_UNAVAILABLE, 404),
    isLoading: false,
  },
  { pin: 'bad@@pin', versionError: null, isLoading: false },
  { pin: 'v@1', versionError: null, isLoading: true },
])('keeps activity reachable when its source version is %j', source => {
  expect(resolveDashboardBodyState({
    ...source,
    isActivity: true,
    versionId: '',
    hasVersionData: false,
  })).toBe('content')
})

test('withholds the version outlet when a paused query has no version data', () => {
  expect(resolveDashboardBodyState({
    isActivity: false,
    versionId: 'v@1',
    pin: 'v@1',
    hasVersionData: false,
    isLoading: false,
    versionError: null,
  })).toBe('error')
})
