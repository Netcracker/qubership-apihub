import { QueryClient, QueryClientProvider, type QueryKey } from '@tanstack/react-query'
import { createElement, type FC, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import { dashboardQueryKey } from '../catalog/catalogQueryKeys'
import { ConfigureDashboardPage } from './ConfigureDashboardPage'
import { DashboardJdeps } from './DashboardJdeps'

jest.mock('react-router', () => ({
  useParams: () => ({ dashboardId: 'd' }),
  useSearchParams: () => [new URLSearchParams({ from: 'v@1' })],
  useNavigate: () => jest.fn(),
  useOutletContext: () => ({ dashboardId: 'd', version: 'v@1' }),
}))
jest.mock('@portal/utils/requests', () => ({ portalRequestJson: jest.fn() }))
jest.mock('@portal/routes/root/BasePage/Notification', () => ({ useShowSuccessNotification: () => jest.fn() }))
jest.mock(
  '@netcracker/qubership-apihub-ui-shared/hooks/common/useDocumentTitle',
  () => ({ useDocumentTitle: jest.fn() }),
)
jest.mock('@netcracker/qubership-apihub-ui-shared/hooks/searchparams/useExpandNavigationMenuSearchParam', () => ({
  useExpandNavigationMenuSearchParam: () => [false, jest.fn()],
}))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/PageLayout', () => ({
  PageLayout: ({ toolbar }: { toolbar: ReactNode }) => toolbar,
}))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/BodyCard', () => ({ BodyCard: () => null }))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/NavigationMenu', () => ({ NavigationMenu: () => null }))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/UploadButton', () => ({ UploadButton: () => null }))
jest.mock('./DashboardToolbar', () => ({ DashboardToolbar: ({ action }: { action: ReactNode }) => action }))
jest.mock('./DashboardNavigation', () => ({ DashboardSidebar: () => null }))
jest.mock('./DashboardReferenceEditor', () => ({ DashboardReferenceEditor: () => null }))
jest.mock('./DashboardReferences', () => ({ DashboardReferenceList: () => null }))
jest.mock('./PublishDashboardDialog', () => ({ PublishDashboardDialog: () => null }))
jest.mock('./useDashboardPublicationStatus', () => ({ useDashboardPublicationStatus: () => ({}) }))

const dashboardKey = dashboardQueryKey('d')
const versionKey = [...dashboardKey, 'version', 'v@1']
const referencesKey = [...versionKey, 'references']
const reportKey = [...versionKey, 'jdeps']
const client = new QueryClient({
  defaultOptions: { queries: { retryOnMount: false, refetchOnMount: false } },
  logger: { log: console.log, warn: console.warn, error: jest.fn() },
})

beforeEach(() => {
  client.setQueryData(dashboardKey, { dashboardId: 'd', name: 'Dashboard', permissions: ['manage_draft_version'] })
  client.setQueryData(versionKey, { dashboardId: 'd', version: 'v@1' })
  client.setQueryData(referencesKey, { references: [] })
  client.setQueryData(reportKey, null)
})

afterEach(() => client.clear())

test('shows the publication form when the revision has no jdeps report', () => {
  expectPublicationForm()
})

test.each([
  { section: 'version', key: versionKey },
  { section: 'references', key: referencesKey },
  { section: 'jdeps', key: reportKey },
])('keeps the publication form when refreshing $section fails', async ({ key }) => {
  expectPublicationForm()
  await failRequest(key)
  expectPublicationForm()
})

test('shows an error if the initial source request fails', async () => {
  client.removeQueries({ queryKey: reportKey })
  await failRequest(reportKey)
  const html = renderPage(ConfigureDashboardPage)
  expect(html).toContain('MuiAlert-standardError')
  expect(html).toContain('Request failed')
})

test('explains that this revision has no jdeps report', () => {
  const html = renderPage(DashboardJdeps)
  expect(html).toContain('MuiAlert-standardInfo')
  expect(html).toContain('No jdeps report for this revision.')
})

test('shows a loading indicator while fetching the first report', () => {
  client.removeQueries({ queryKey: reportKey })
  expect(renderPage(DashboardJdeps)).toContain('role="progressbar"')
})

test('shows an error when the report request fails for another reason', async () => {
  client.removeQueries({ queryKey: reportKey })
  await failRequest(reportKey)
  const html = renderPage(DashboardJdeps)
  expect(html).toContain('MuiAlert-standardError')
  expect(html).toContain('Request failed')
})

function expectPublicationForm(): void {
  const html = renderPage(ConfigureDashboardPage)
  expect(html).toContain('data-testid="PublishButton"')
  expect(html).not.toContain('role="progressbar"')
  expect(html).not.toContain('role="alert"')
}

async function failRequest(key: QueryKey): Promise<void> {
  const error = new HttpError('Request failed', '5000', 500)
  await expect(client.fetchQuery({ queryKey: key, queryFn: () => Promise.reject(error) })).rejects.toBe(error)
}

function renderPage(page: FC): string {
  return renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(page)))
}
