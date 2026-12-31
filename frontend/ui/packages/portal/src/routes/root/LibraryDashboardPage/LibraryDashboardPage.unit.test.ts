import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createPath, Route, Router, Routes } from 'react-router'

import { useDocumentTitle } from '@netcracker/qubership-apihub-ui-shared/hooks/common/useDocumentTitle'
import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import { LIBRARY_DASHBOARD_PATH_PATTERN, LIBRARY_DASHBOARD_VERSION_PATTERN } from '@portal/routes'

import { CatalogErrorCodes } from '../catalog/catalogErrorCodes'
import { DashboardActivity, LibraryDashboardPage } from './LibraryDashboardPage'

const dashboard = { dashboardId: 'ws.d', name: 'Team Dashboard' }
const mockVersion = jest.fn<{ error: Error | null; isInitialLoading: boolean }, []>(() => ({
  error: null,
  isInitialLoading: false,
}))

jest.mock('@netcracker/qubership-apihub-ui-shared/components/ErrorPage', () => ({}))
jest.mock('@netcracker/qubership-apihub-ui-shared/hooks/common/useDocumentTitle', () => ({
  useDocumentTitle: jest.fn(),
}))
jest.mock('@portal/components/LibrarySettingsButton', () => ({ LibrarySettingsButton: () => null }))
jest.mock('@portal/routes/BackwardLocationProvider', () => ({ useBackwardLocationContext: () => ({}) }))
jest.mock('../catalog/CatalogActivityList', () => ({ CatalogActivityList: () => 'Activity entries' }))
jest.mock('../LibraryPage/LibraryBreadcrumbs', () => ({ LibraryBreadcrumbs: () => null }))
jest.mock('./api/useDashboard', () => ({ useDashboard: () => ({ data: dashboard }) }))
jest.mock('./api/useDashboardVersions', () => ({
  useDashboardVersion: () => mockVersion(),
  useLatestDashboardVersion: () => ({ isInitialLoading: false }),
  useDashboardVersions: () => ({ isInitialLoading: false }),
}))
jest.mock('./DashboardNavigation', () => ({
  DashboardNavigation: ({ children }: { children: ReactNode }) => children,
}))

const dashboardPath = '/portal/library-dashboards/ws.d'
const unavailable = new HttpError('Revision unavailable', CatalogErrorCodes.REVISION_UNAVAILABLE, 404)

beforeEach(() => jest.clearAllMocks())

test.each([
  { pin: 'deleted@1', error: unavailable, message: 'This revision is unavailable. Select another revision.' },
  { pin: 'bad@@pin', error: null, message: 'Invalid dashboard version.' },
])('offers version recovery and sets the dashboard title for $pin', ({ pin, error, message }) => {
  mockVersion.mockReturnValueOnce({ error: error, isInitialLoading: false })

  const html = renderDashboard(`/versions/${encodeURIComponent(pin)}/overview`)

  expect(html).toContain(message)
  expect(html).toContain('aria-label="Select dashboard version"')
  expect(html).toContain('data-testid="CreateVersionButton"')
  expect(html).not.toContain('data-testid="VersionStatusChip"')
  expect(html).not.toContain('data-testid="EditButton"')
  expect(jest.mocked(useDocumentTitle).mock.calls).toEqual([[[dashboard.name]]])
  if (!error) {
    expect(html).toContain('bad@@pin')
    expect(html).not.toContain('aria-label="Select dashboard revision"')
  }
})

test.each(
  [
    ['/activity', null],
    ['/activity?from=deleted%401', unavailable],
  ] as const,
)('keeps activity reachable at %s', (path, error) => {
  mockVersion.mockReturnValueOnce({ error: error, isInitialLoading: false })

  const html = renderDashboard(path)

  expect(html).toContain('Activity entries')
  expect(html).toContain('>Create Version</button>')
  expect(html).not.toContain('aria-label="Select dashboard version"')
  expect(jest.mocked(useDocumentTitle).mock.calls).toEqual([[['Activity History', dashboard.name]]])
})

test('offers to create the first version from the dashboard root', () => {
  const html = renderDashboard('')

  expect(html).toContain('>Create Version</button>')
  expect(html).not.toContain('aria-label="Select dashboard version"')
})

function renderDashboard(path: string): string {
  const navigator = {
    createHref: to => (typeof to === 'string' ? to : createPath(to)),
    go: jest.fn(),
    push: jest.fn(),
    replace: jest.fn(),
  } satisfies NonNullable<Parameters<typeof Router>[0]['navigator']>
  return renderToStaticMarkup(createElement(
    Router,
    { location: dashboardPath + path, navigator: navigator, static: true },
    createElement(
      Routes,
      null,
      createElement(
        Route,
        { path: LIBRARY_DASHBOARD_PATH_PATTERN, element: createElement(LibraryDashboardPage) },
        createElement(Route, {
          path: `${LIBRARY_DASHBOARD_VERSION_PATTERN}/overview`,
          element: createElement('p', null, 'Dashboard overview'),
        }),
        createElement(Route, { path: 'activity', element: createElement(DashboardActivity) }),
      ),
    ),
  ))
}
