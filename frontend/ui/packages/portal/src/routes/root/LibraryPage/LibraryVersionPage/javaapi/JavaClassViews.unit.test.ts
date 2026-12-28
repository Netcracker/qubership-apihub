import { IconButton } from '@mui/material'
import { Children, createElement, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Navigate, useSearchParams } from 'react-router'

import { ContractPreviewPanel } from '@netcracker/qubership-apihub-ui-shared/components/ContractPreviewPanel'
import { PageLayout } from '@netcracker/qubership-apihub-ui-shared/components/PageLayout'
import { JsonRawSpecView } from '@netcracker/qubership-apihub-ui-shared/components/SpecificationDialog/JsonRawSpecView'
import { ToolbarTitle } from '@netcracker/qubership-apihub-ui-shared/components/ToolbarTitle'
import type { ToolbarProps } from '@netcracker/qubership-apihub-ui-shared/components/Toolbar'

import { useBackwardLocationContext } from '@portal/routes/BackwardLocationProvider'
import { useSpecViewMode } from '@portal/routes/root/PortalPage/VersionPage/DocumentPreviewPage/useSpecViewMode'

import { useLibraryJavaClass } from '../useLibraryJavaClass'
import { JavaClassPage } from './JavaClassPage'
import { JavaClassPreview } from './JavaClassPreview'
import { useJavaClassNavigationLinkBuilder } from './useJavaClassNavigationLinkBuilder'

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
  Navigate: jest.fn(() => null),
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
  JsonRawSpecView: jest.fn(() => null),
}))
jest.mock('@portal/routes/BackwardLocationProvider', () => ({ useBackwardLocationContext: jest.fn() }))
jest.mock('@portal/routes/root/PortalPage/VersionPage/DocumentPreviewPage/useSpecViewMode', () => ({
  useSpecViewMode: jest.fn(),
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
jest.mock('./JavaClassTitleWithMeta', () => ({ JavaClassTitleWithMeta: () => null }))
jest.mock('./libraryClassDocument', () => ({ toLibraryClassListItems: () => [] }))

const VALID_DATA: NonNullable<ReturnType<typeof useLibraryJavaClass>['data']> = {
  document: { artifacts: [] },
  hasClass: true,
  raw: { class: null },
}
const NESTED_ONLY_DATA: typeof VALID_DATA = {
  ...VALID_DATA,
  hasClass: false,
  raw: {
    class: null,
    changes: [],
    nestedChanges: [{ classId: 'example.Order$Item', kind: 'class', status: 'removed', severity: 'breaking' }],
  },
}

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(useSearchParams).mockReturnValue([new URLSearchParams('document=diff'), jest.fn()])
  jest.mocked(useBackwardLocationContext).mockReturnValue({})
  jest.mocked(useSpecViewMode).mockReturnValue(['doc', jest.fn()])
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
  test.each([
    ['error', { data: VALID_DATA, error: new Error('Request failed'), isLoading: false }, false, false],
    ['nested-only changes', { data: NESTED_ONLY_DATA, error: null, isLoading: false }, true, false],
    ['unavailable', { data: null, error: null, isLoading: false }, false, false],
    ['removed class', { data: VALID_DATA, error: null, isLoading: false }, true, true],
  ] as const)('sets view toggler visibility for %s', (_state, result, pageVisible, previewVisible) => {
    jest.mocked(useLibraryJavaClass).mockReturnValue(result)
    expect(!!renderPage().action).toBe(pageVisible)

    renderToStaticMarkup(createElement(JavaClassPreview, {
      libraryId: 'library', version: '2.0', className: 'example.Order', javaClass: undefined,
      navigationLinkBuilder: () => '#', maxWidthHeaderToolbar: 300,
    }))
    expect(!!jest.mocked(ContractPreviewPanel).mock.calls[0][0].action).toBe(previewVisible)
  })

  test('explains nested-only changes in Doc view', () => {
    jest.mocked(useLibraryJavaClass).mockReturnValue({ data: NESTED_ONLY_DATA, error: null, isLoading: false })

    renderPage()
    const [[{ body }]] = jest.mocked(PageLayout).mock.calls
    expect(renderToStaticMarkup(createElement(Fragment, null, body)))
      .toContain('Only nested-class changes are available for this type.')
  })

  test('reports a missing type in Doc view when no nested changes exist', () => {
    jest.mocked(useLibraryJavaClass).mockReturnValue({
      data: { ...NESTED_ONLY_DATA, raw: { class: null, changes: [], nestedChanges: [] } },
      error: null,
      isLoading: false,
    })

    renderPage()
    const [[{ body }]] = jest.mocked(PageLayout).mock.calls
    expect(renderToStaticMarkup(createElement(Fragment, null, body))).toContain('Java type not found.')
  })

  test('renders the nested-only payload in Raw view', () => {
    jest.mocked(useLibraryJavaClass).mockReturnValue({ data: NESTED_ONLY_DATA, error: null, isLoading: false })
    jest.mocked(useSpecViewMode).mockReturnValue(['raw', jest.fn()])

    renderPage()
    const [[{ body }]] = jest.mocked(PageLayout).mock.calls
    renderToStaticMarkup(createElement(Fragment, null, body))
    expect(jest.mocked(JsonRawSpecView).mock.calls[0]?.[0].data).toEqual(NESTED_ONLY_DATA.raw)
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

test('preserves the comparison pair when redirecting to API Reference', () => {
  const query = new URLSearchParams('previousLibraryId=base&previousVersion=1.0&search=Order')
  jest.mocked(useSearchParams).mockReturnValue([query, jest.fn()])
  renderToStaticMarkup(createElement(JavaClassPage))

  expect(jest.mocked(Navigate).mock.calls[0]?.[0].to).toEqual({
    pathname: '/portal/libraries/library/versions/2.0/operations',
    search: '?javaClass=example.Order&previousLibraryId=base&previousVersion=1.0',
  })
})

test('preserves the comparison pair when following a viewer type reference', () => {
  const query = new URLSearchParams('previousLibraryId=base&previousVersion=1.0&document=diff&search=Order')
  jest.mocked(useSearchParams).mockReturnValue([query, jest.fn()])
  let link: string | undefined
  const Probe = (): null => {
    link = useJavaClassNavigationLinkBuilder()('example.Base', 'CLASS')
    return null
  }
  renderToStaticMarkup(createElement(Probe))

  expect(link).toBe(
    '/portal/libraries/library/versions/2.0/operations?javaClass=example.Base&previousLibraryId=base&previousVersion=1.0',
  )
})

test.each([
  ['CLASS', 'CLASS'],
  ['INTERFACE', null],
] as const)('keeps the comparison pair when the target kind is %s', (kind, expectedFilter) => {
  const query = new URLSearchParams('javaType=CLASS&previousLibraryId=base&previousVersion=1.0')
  jest.mocked(useSearchParams).mockReturnValue([query, jest.fn()])
  let link: string | undefined
  const Probe = (): null => {
    link = useJavaClassNavigationLinkBuilder()('example.Base', kind)
    return null
  }
  renderToStaticMarkup(createElement(Probe))

  const target = new URL(link ?? '', 'https://portal.example')
  expect(target.searchParams.get('javaType')).toBe(expectedFilter)
  expect(target.searchParams.get('previousLibraryId')).toBe('base')
  expect(target.searchParams.get('previousVersion')).toBe('1.0')
})
