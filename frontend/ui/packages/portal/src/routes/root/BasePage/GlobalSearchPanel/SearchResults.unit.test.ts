import { Button, type ButtonProps } from '@mui/material'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { useLibrariesBackendEnabled } from '@netcracker/qubership-apihub-ui-shared/features/system-extensions/useSystemExtensions'

import { type ApiContract, JAVA_API_CONTRACT } from '@portal/entities/global-search'

import { useJavaClassesGlobalSearch } from './api/useJavaClassesGlobalSearch'
import { useLibrariesGlobalSearch } from './api/useLibrariesGlobalSearch'
import {
  DOCUMENTS_TAB,
  OPERATIONS_TAB,
  PACKAGES_TAB,
  useGlobalSearchActiveTab,
  useGlobalSearchText,
} from './GlobalSearchTextProvider'
import { JavaClassSearchList } from './JavaClassSearchList'
import { LibrarySearchList } from './LibrarySearchList'
import { SearchResults } from './SearchResults'
import { useDocumentsGlobalSearch } from './useDocumentsGlobalSearch'
import { useOperationsGlobalSearch } from './useOperationsGlobalSearch'
import { usePackagesGlobalSearch } from './usePackagesGlobalSearch'

jest.mock('@mui/material', () => ({
  ...jest.requireActual('@mui/material'),
  Button: jest.fn((props: ButtonProps) => createElement('button', {}, props.children)),
}))

jest.mock('./GlobalSearchTextProvider', () => ({
  ...jest.requireActual('./GlobalSearchTextProvider'),
  useGlobalSearchActiveTab: jest.fn(),
  useGlobalSearchText: jest.fn(),
  useSetGlobalSearchText: () => jest.fn(),
  useSetGlobalSearchActiveTab: () => jest.fn(),
}))
jest.mock(
  '@netcracker/qubership-apihub-ui-shared/features/system-extensions/useSystemExtensions',
  () => ({ useLibrariesBackendEnabled: jest.fn() }),
)
jest.mock('./api/useLibrariesGlobalSearch', () => ({ useLibrariesGlobalSearch: jest.fn() }))
jest.mock('./api/useJavaClassesGlobalSearch', () => ({ useJavaClassesGlobalSearch: jest.fn() }))
jest.mock('./useOperationsGlobalSearch', () => ({ useOperationsGlobalSearch: jest.fn() }))
jest.mock('./useDocumentsGlobalSearch', () => ({ useDocumentsGlobalSearch: jest.fn() }))
jest.mock('./usePackagesGlobalSearch', () => ({ usePackagesGlobalSearch: jest.fn() }))
jest.mock('./ContractElementSearchList', () => ({ ContractElementSearchList: () => null }))
jest.mock('./DocumentSearchList', () => ({ DocumentSearchList: () => null }))
jest.mock('./PackageSearchList', () => ({ PackageSearchList: () => null }))
jest.mock('./LibrarySearchList', () => ({ LibrarySearchList: jest.fn(() => 'Library results') }))
jest.mock('./JavaClassSearchList', () => ({ JavaClassSearchList: jest.fn(() => 'Java results') }))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/SearchBar', () => ({ SearchBar: () => null }))
jest.mock('./SearchResultSkeleton', () => ({ SearchResultSkeleton: () => 'Loading search results' }))
jest.mock('@portal/routes/EventBusProvider', () => ({ APPLY_GLOBAL_SEARCH_FILTERS: 'filters' }))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/Placeholder', () => ({
  CONTENT_PLACEHOLDER_AREA: 'content',
  NO_SEARCH_RESULTS: 'No search results',
  Placeholder: ({ message, 'data-testid': testId }: { message: string; 'data-testid': string }) =>
    createElement('div', { 'data-testid': testId }, message),
}))
jest.mock('react-use', () => ({
  useEvent: (_: string, callback: (event: unknown) => void) => {
    if (!mockFiltersApplied) {
      mockFiltersApplied = true
      callback({
        detail: {
          filters: {
            workspace: mockWorkspace,
            workspaceName: 'Example workspace',
            apiContract: mockApiContract,
            packageIds: ['workspace.lib'],
            versions: ['1'],
          },
        },
      })
    }
  },
}))

let mockWorkspace: string | undefined
let mockApiContract: ApiContract
let mockFiltersApplied = false

beforeEach(() => {
  jest.clearAllMocks()
  mockWorkspace = 'workspace'
  mockApiContract = JAVA_API_CONTRACT
  mockFiltersApplied = false
  jest.mocked(useLibrariesBackendEnabled).mockReturnValue(true)
  jest.mocked(useGlobalSearchText).mockReturnValue('Example')
  jest.mocked(useOperationsGlobalSearch).mockReturnValue([{ contractElements: [] }, false, jest.fn(), false, false])
  const emptyResults = { operations: [], documents: [], packages: [], mcpContracts: [], ddlContracts: [] }
  jest.mocked(useDocumentsGlobalSearch).mockReturnValue([emptyResults, false, jest.fn(), false, false])
  jest.mocked(usePackagesGlobalSearch).mockReturnValue([emptyResults, false, jest.fn(), false, false])
  jest.mocked(useLibrariesGlobalSearch).mockReturnValue(createSearchResult())
  jest.mocked(useJavaClassesGlobalSearch).mockReturnValue(createSearchResult())
})

test('routes REST searches to the Portal even when libraries are enabled', () => {
  mockApiContract = 'rest'
  jest.mocked(useGlobalSearchActiveTab).mockReturnValue(OPERATIONS_TAB)
  const markup = renderToStaticMarkup(createElement(SearchResults))
  expect(markup).toContain('NoOperationsPlaceholder')
  expect(jest.mocked(useOperationsGlobalSearch).mock.calls.at(-1)?.[0].enabled).toBe(true)
  expect(jest.mocked(useLibrariesGlobalSearch).mock.calls.at(-1)?.[0].enabled).toBe(false)
  expect(jest.mocked(useJavaClassesGlobalSearch).mock.calls.at(-1)?.[0].enabled).toBe(false)
})

test('keeps three standard tabs and shows an empty Documents tab for JavaAPI', () => {
  jest.mocked(useGlobalSearchActiveTab).mockReturnValue(DOCUMENTS_TAB)
  const markup = renderToStaticMarkup(createElement(SearchResults))
  for (
    const testId of [
      'ApiOperationsTabButton',
      'DocumentsTabButton',
      'PackagesTabButton',
    ]
  ) {
    expect(markup).toContain(`data-testid="${testId}"`)
  }
  expect(markup.match(/role="tab"/g)).toHaveLength(3)
  expect(markup).toContain('data-testid="NoDocumentsPlaceholder">No documents to display')
  expectPortalSearchDisabled()
  expect(jest.mocked(useLibrariesGlobalSearch).mock.lastCall?.[0].enabled).toBe(false)
  expect(jest.mocked(useJavaClassesGlobalSearch).mock.lastCall?.[0].enabled).toBe(false)
})

describe.each([
  {
    tab: PACKAGES_TAB as typeof PACKAGES_TAB,
    hook: useLibrariesGlobalSearch,
    empty: 'NoLibrariesPlaceholder',
    workspace: 'SelectWorkspaceForLibrariesPlaceholder',
    results: 'Library results',
    data: {
      libraries: [{ kind: 'library' as const, libraryId: 'w.lib', name: 'Example' }, {
        kind: 'dashboard' as const,
        libraryId: 'w.d',
        name: 'Example dashboard',
      }],
    },
  },
  {
    tab: OPERATIONS_TAB as typeof OPERATIONS_TAB,
    hook: useJavaClassesGlobalSearch,
    empty: 'NoJavaApiPlaceholder',
    workspace: 'SelectWorkspaceForJavaApiPlaceholder',
    results: 'Java results',
    data: { classes: [{ libraryId: 'w.lib', version: '1', classId: 'Example', qualifiedName: 'org.Example' }] },
  },
])('$tab panel', ({ tab, hook, empty, workspace, results, data }) => {
  beforeEach(() => jest.mocked(useGlobalSearchActiveTab).mockReturnValue(tab))

  test('routes the active tab to libraries-backend with the applicable filters', () => {
    jest.mocked(hook).mockReturnValue({ ...createSearchResult(), ...data })
    const markup = renderToStaticMarkup(createElement(SearchResults))
    expect(markup).toContain(results)
    expectPortalSearchDisabled()
    expect(jest.mocked(useLibrariesGlobalSearch).mock.calls.at(-1)?.[0]).toEqual({
      workspace: 'workspace',
      textFilter: 'Example',
      enabled: tab === PACKAGES_TAB,
    })
    expect(jest.mocked(useJavaClassesGlobalSearch).mock.calls.at(-1)?.[0]).toEqual({
      workspace: 'workspace',
      libraryId: 'workspace.lib',
      version: '1',
      textFilter: 'Example',
      enabled: tab === OPERATIONS_TAB,
    })
    if (tab === OPERATIONS_TAB) {
      expect(jest.mocked(JavaClassSearchList).mock.lastCall?.[0].workspaceName).toBe('Example workspace')
    }
  })

  // Search requires a top-level workspace; missing and nested workspaces display the selection prompt.
  test.each(
    [
      ['missing', undefined],
      ['nested', 'w.child'],
    ] as const,
  )('requests workspace selection when the workspace is %s', (_case, value) => {
    mockWorkspace = value
    const markup = renderToStaticMarkup(createElement(SearchResults))
    expect(markup).toContain(workspace)
    if (tab === PACKAGES_TAB) {
      expect(markup).toContain('Select a workspace in Filters to search libraries and dashboards')
    }
  })

  test('shows request errors before workspace selection', () => {
    mockWorkspace = undefined
    jest.mocked(hook).mockReturnValue({ ...createSearchResult(), error: new Error('Search failed') })
    const markup = renderToStaticMarkup(createElement(SearchResults))
    expect(markup).toContain('Search failed')
    expect(markup).not.toContain(workspace)
  })

  test('shows initial loading before empty results', () => {
    jest.mocked(hook).mockReturnValue({ ...createSearchResult(), isLoading: true })
    expect(renderToStaticMarkup(createElement(SearchResults))).toContain('Loading search results')
  })

  // An initial request error with a valid workspace offers a Retry action that refetches the query.
  test('shows Retry calling refetch when an initial request fails', () => {
    const refetch = jest.fn()
    const fetchNextPage = jest.fn()
    jest.mocked(hook).mockReturnValue({
      ...createSearchResult(),
      error: new Error('Search failed'),
      refetch: refetch,
      fetchNextPage: fetchNextPage,
    })
    const markup = renderToStaticMarkup(createElement(SearchResults))
    expect(markup).toContain('role="alert"')
    expect(markup).toContain('Search failed')
    expect(markup).toContain('Retry')
    const retry = jest.mocked(Button).mock.calls.find(([props]) => props.children === 'Retry')?.[0]
    retry?.onClick?.({} as Parameters<NonNullable<ButtonProps['onClick']>>[0])
    expect(refetch).toHaveBeenCalledTimes(1)
    expect(fetchNextPage).not.toHaveBeenCalled()
  })

  // Retained-results errors pause automatic pagination and dispatch Retry to fetchNextPage or refetch by error source.
  test.each([
    { label: 'a next-page failure', isFetchNextPageError: true, expectedTarget: 'fetchNextPage' as const },
    { label: 'a refetch failure', isFetchNextPageError: false, expectedTarget: 'refetch' as const },
  ])('preserves loaded results after $label and retries via $expectedTarget', ({
    isFetchNextPageError,
    expectedTarget,
  }) => {
    const fetchNextPage = jest.fn()
    const refetch = jest.fn()
    jest.mocked(hook).mockReturnValue({
      ...createSearchResult(),
      ...data,
      error: new Error('Request failed'),
      hasNextPage: true,
      isFetchNextPageError: isFetchNextPageError,
      fetchNextPage: fetchNextPage,
      refetch: refetch,
    })
    const markup = renderToStaticMarkup(createElement(SearchResults))
    expect(markup).toContain(results)
    expect(markup).toContain('role="alert"')
    expect(markup).toContain('Request failed')
    expect(markup).toContain('Retry')
    expect(markup.indexOf(results)).toBeLessThan(markup.indexOf('role="alert"'))
    const list = tab === PACKAGES_TAB ? LibrarySearchList : JavaClassSearchList
    expect(jest.mocked(list).mock.calls.at(-1)?.[0].hasNextPage).toBe(false)
    expect(fetchNextPage).not.toHaveBeenCalled()
    expect(refetch).not.toHaveBeenCalled()
    const retry = jest.mocked(Button).mock.calls.find(([props]) => props.children === 'Retry')?.[0]
    retry?.onClick?.({} as Parameters<NonNullable<ButtonProps['onClick']>>[0])
    expect(fetchNextPage).toHaveBeenCalledTimes(expectedTarget === 'fetchNextPage' ? 1 : 0)
    expect(refetch).toHaveBeenCalledTimes(expectedTarget === 'refetch' ? 1 : 0)
  })

  test('uses the default empty message for whitespace searches', () => {
    jest.mocked(useGlobalSearchText).mockReturnValue('   ')
    const markup = renderToStaticMarkup(createElement(SearchResults))
    expect(markup).toContain(empty)
    expect(markup).toContain(
      tab === PACKAGES_TAB ? 'No libraries or dashboards to display' : 'No API Reference to display',
    )
  })
})

function expectPortalSearchDisabled(): void {
  expect(jest.mocked(useOperationsGlobalSearch).mock.lastCall?.[0].enabled).toBe(false)
  expect(jest.mocked(useDocumentsGlobalSearch).mock.lastCall?.[0].enabled).toBe(false)
  expect(jest.mocked(usePackagesGlobalSearch).mock.lastCall?.[0].enabled).toBe(false)
}
function createSearchResult():
  & ReturnType<typeof useLibrariesGlobalSearch>
  & ReturnType<typeof useJavaClassesGlobalSearch>
{
  return {
    libraries: [],
    classes: [],
    isLoading: false,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
    hasNextPage: false,
    error: null,
    fetchNextPage: jest.fn(),
    refetch: jest.fn(),
  }
}
