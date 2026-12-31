import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router'

import { JavaClassPreviewContent } from '../LibraryPage/LibraryVersionPage/javaapi/JavaClassPreviewContent'
import { DashboardClassPreview } from './DashboardClassPage'

const mockClassDetails = jest.fn()

jest.mock('react-router', () => ({
  ...jest.requireActual('react-router'),
  useOutletContext: () => ({ dashboardId: 'd', version: 'v@1' }),
}))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/Placeholder', () => ({ Placeholder: () => null }))
jest.mock('./api/useDashboardClasses', () => ({ useDashboardClassDetails: () => mockClassDetails() }))
jest.mock(
  '../LibraryPage/LibraryVersionPage/useLibraryJavaClass',
  () => ({ buildLibraryJavaClassData: () => undefined }),
)
jest.mock('../LibraryPage/LibraryVersionPage/javaapi/JavaClassPreviewContent', () => ({
  JavaClassPreviewContent: jest.fn(() => null),
}))

beforeEach(() => jest.clearAllMocks())

test('keeps the Java preview mounted while the next class loads', () => {
  mockClassDetails.mockReturnValueOnce({ data: undefined, isInitialLoading: true, error: null })

  renderPreview()

  expect(jest.mocked(JavaClassPreviewContent).mock.calls[0]?.[0]).toMatchObject({ isLoading: true })
})

test('preserves the source from the URL in links to other types', () => {
  const source = '["d","v@1",null,"lib","2.0",null]'
  mockClassDetails.mockReturnValueOnce({
    data: [{ dashboardId: 'd', dashboardVersion: 'v@1', libraryId: 'lib', version: '2.0' }],
    isInitialLoading: false,
    error: null,
  })

  renderPreview(`?source=${encodeURIComponent(source)}`)

  const [[{ navigationLinkBuilder }]] = jest.mocked(JavaClassPreviewContent).mock.calls
  expect(navigationLinkBuilder('example.Bar')).toBe(
    `/portal/library-dashboards/d/versions/v%401/classes/example.Bar?usedOnly=true&source=${
      encodeURIComponent(source)
    }`,
  )
})

function renderPreview(search = ''): void {
  renderToStaticMarkup(createElement(
    StaticRouter,
    { location: `/classes/example.Foo${search}` },
    createElement(DashboardClassPreview, { classId: 'example.Foo', usedOnly: true }),
  ))
}
