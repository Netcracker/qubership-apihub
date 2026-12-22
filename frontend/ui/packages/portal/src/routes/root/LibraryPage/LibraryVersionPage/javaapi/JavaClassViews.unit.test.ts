import { IconButton } from '@mui/material'
import { Children, createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { useSearchParams } from 'react-router'

import { ContractPreviewPanel } from '@netcracker/qubership-apihub-ui-shared/components/ContractPreviewPanel'
import { PageLayout } from '@netcracker/qubership-apihub-ui-shared/components/PageLayout'
import { ToolbarTitle } from '@netcracker/qubership-apihub-ui-shared/components/ToolbarTitle'
import type { ToolbarProps } from '@netcracker/qubership-apihub-ui-shared/components/Toolbar'

import { useBackwardLocationContext } from '@portal/routes/BackwardLocationProvider'
import { useLibraryJavaClass } from '../useLibraryJavaClass'
import { JavaClassPage } from './JavaClassPage'
import { JavaClassPreview } from './JavaClassPreview'

jest.mock('@netcracker/qubership-apihub-ui-shared/components/ErrorPage', () => ({ ErrorPage: () => null }))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator', () => ({ LoadingIndicator: () => null }))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/Toolbar', () => ({ Toolbar: () => null }))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/ToolbarTitle', () => ({ ToolbarTitle: () => null }))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/SpecViewToggler', () => ({
  DOC_SPEC_VIEW_MODE: 'doc', RAW_SPEC_VIEW_MODE: 'raw', SpecViewToggler: () => null,
}))
jest.mock('./JavaClassViewModeToggler', () => ({ JavaClassViewModeToggler: () => null }))

const mockNavigate = jest.fn()
jest.mock('react-router', () => ({
  ...jest.requireActual('react-router'),
  useParams: () => ({ libraryId: 'library', versionId: '2.0', className: 'example.Order' }),
  useSearchParams: jest.fn(),
  useNavigate: () => mockNavigate,
}))
jest.mock('@netcracker/qubership-apihub-api-doc-viewer', () => ({ JavaClassViewer: () => null }))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/PageLayout', () => ({ PageLayout: jest.fn(() => null) }))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/ContractPreviewPanel', () => ({
  ContractPreviewPanel: jest.fn(() => null),
}))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/SpecificationDialog/JsonRawSpecView', () => ({
  JsonRawSpecView: () => null,
}))
jest.mock('@portal/routes/BackwardLocationProvider', () => ({ useBackwardLocationContext: jest.fn() }))
jest.mock('@portal/routes/root/PortalPage/VersionPage/DocumentPreviewPage/useSpecViewMode', () => ({
  useSpecViewMode: () => ['doc', jest.fn()],
}))
jest.mock('@portal/routes/root/useLibrary', () => ({
  useLibrary: () => ({ library: { libraryId: 'library', name: 'Library' }, isLoading: false }),
}))
jest.mock('@portal/routes/root/LibraryPage/useLibraryVersions', () => ({
  useLibraryVersion: () => ({ version: { version: '2.0' }, isLoading: false }),
}))
jest.mock('@portal/routes/root/LibraryPage/LibraryBreadcrumbs', () => ({ LibraryBreadcrumbs: () => null }))
jest.mock('../useLibraryJavaClass', () => ({
  useLibraryJavaClass: jest.fn(),
}))
jest.mock('./useJavaClassNavigationLinkBuilder', () => ({ useJavaClassNavigationLinkBuilder: () => jest.fn() }))
jest.mock('./JavaClassTitleWithMeta', () => ({ JavaClassTitleWithMeta: () => null }))
jest.mock('./libraryClassDocument', () => ({ toLibraryClassListItems: () => [] }))

const VALID_DATA: NonNullable<ReturnType<typeof useLibraryJavaClass>['data']> = {
  document: { artifacts: [] },
  javaClass: {
    className: 'example.Order', displayName: 'Order', packageName: 'example', typeKind: 'CLASS',
    memberCount: 0, memberKindCounts: { FIELD: 0, CONSTRUCTOR: 0, METHOD: 0 },
    changeCounts: { breaking: 0, 'non-breaking': 0, annotation: 0 }, changes: [], elements: [],
  },
  raw: { class: null },
}

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(useSearchParams).mockReturnValue([new URLSearchParams('document=diff'), jest.fn()])
  jest.mocked(useBackwardLocationContext).mockReturnValue({})
})

function renderPage(): ToolbarProps {
  renderToStaticMarkup(createElement(JavaClassPage))
  return (jest.mocked(PageLayout).mock.calls[0][0].toolbar as ReactElement<ToolbarProps>).props
}

function findHeaderChild<Props>(header: ReactNode, component: ReactElement['type']): ReactElement<Props> {
  if (isValidElement<{ children: ReactNode }>(header)) {
    const match = Children.toArray(header.props.children).find(child =>
      isValidElement<Props>(child) && child.type === component)
    if (isValidElement<Props>(match)) {
      return match
    }
  }
  throw new Error('Missing toolbar header element')
}

describe('Java class view actions', () => {
  // The full page and preview expose the view toggler only for usable class content, including removed classes.
  test.each([
    ['error', { data: VALID_DATA, error: new Error('Request failed'), isLoading: false }, false],
    ['missing type', { data: { ...VALID_DATA, javaClass: undefined }, error: null, isLoading: false }, false],
    ['unavailable', { data: null, error: null, isLoading: false }, false],
    ['removed class', { data: VALID_DATA, error: null, isLoading: false }, true],
  ] as const)('sets view toggler visibility for %s based on usable content', (_state, result, visible) => {
    jest.mocked(useLibraryJavaClass).mockReturnValue(result)
    expect(!!renderPage().action).toBe(visible)

    renderToStaticMarkup(createElement(JavaClassPreview, {
      libraryId: 'library', version: '2.0', className: 'example.Order', javaClass: undefined,
      navigationLinkBuilder: () => '#', maxWidthHeaderToolbar: 300,
    }))
    expect(!!jest.mocked(ContractPreviewPanel).mock.calls[0][0].action).toBe(visible)
  })

  // The comparison title remains visible before class data arrives.
  test('keeps the comparison title visible while loading', () => {
    jest.mocked(useLibraryJavaClass).mockReturnValue({ data: undefined, error: null, isLoading: true })
    const title = findHeaderChild<{ value: ReactElement }>(renderPage().header, ToolbarTitle)
    expect(renderToStaticMarkup(title.props.value)).toContain('Compare JavaAPI')
  })

  // Back navigation reconstructs the changes URL and retains any comparison version.
  test.each([
    ['without a comparison', '', undefined],
    ['with a comparison', 'previousVersion=1.0', '?previousVersion=1.0'],
  ])('returns to changes %s', (_case, search, expected) => {
    jest.mocked(useSearchParams).mockReturnValue([new URLSearchParams(`document=diff&${search}`), jest.fn()])
    jest.mocked(useLibraryJavaClass).mockReturnValue({ data: VALID_DATA, error: null, isLoading: false })
    const back = findHeaderChild<{ onClick: () => void }>(renderPage().header, IconButton)
    back.props.onClick()
    expect(mockNavigate.mock.calls[0][0].search).toBe(expected)
  })

  // A saved origin takes priority over the default back link and retains its search filters.
  test('preserves the saved origin including its filters', () => {
    const origin = { pathname: '/portal/libraries/library/versions/2.0/changes', search: '?search=Order' }
    jest.mocked(useBackwardLocationContext).mockReturnValue({ fromOperation: origin })
    jest.mocked(useLibraryJavaClass).mockReturnValue({ data: VALID_DATA, error: null, isLoading: false })
    const back = findHeaderChild<{ onClick: () => void }>(renderPage().header, IconButton)
    back.props.onClick()
    expect(mockNavigate).toHaveBeenCalledWith(origin)
  })
})
