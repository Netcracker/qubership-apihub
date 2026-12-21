import { Button, type ButtonProps } from '@mui/material'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { useLibrariesEnabled } from '@portal/routes/root/useLibrariesEnabled'
import { useJavaClassesGlobalSearch } from './api/useJavaClassesGlobalSearch'
import { useLibrariesGlobalSearch } from './api/useLibrariesGlobalSearch'
import { useGlobalSearchActiveTab, useGlobalSearchText } from './GlobalSearchTextProvider'
import { JavaClassSearchList } from './JavaClassSearchList'
import { LibrarySearchList } from './LibrarySearchList'
import { SearchResults } from './SearchResults'
import { useOperationsGlobalSearch } from './useOperationsGlobalSearch'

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
jest.mock('@portal/routes/root/useLibrariesEnabled', () => ({ useLibrariesEnabled: jest.fn() }))
jest.mock('./api/useLibrariesGlobalSearch', () => ({ useLibrariesGlobalSearch: jest.fn() }))
jest.mock('./api/useJavaClassesGlobalSearch', () => ({ useJavaClassesGlobalSearch: jest.fn() }))
jest.mock('./useOperationsGlobalSearch', () => ({ useOperationsGlobalSearch: jest.fn() }))
jest.mock('./useDocumentsGlobalSearch', () => ({ useDocumentsGlobalSearch: () => [{ documents: [] }] }))
jest.mock('./usePackagesGlobalSearch', () => ({ usePackagesGlobalSearch: () => [{ packages: [] }] }))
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
      callback({ detail: { filters: { workspace: mockWorkspace } } })
    }
  },
}))

let mockWorkspace: string | undefined
let mockFiltersApplied = false

beforeEach(() => {
  jest.clearAllMocks()
  mockWorkspace = 'workspace'
  mockFiltersApplied = false
  jest.mocked(useLibrariesEnabled).mockReturnValue(true)
  jest.mocked(useGlobalSearchText).mockReturnValue('Example')
  jest.mocked(useOperationsGlobalSearch).mockReturnValue([{ contractElements: [] }, false, jest.fn(), false, false])
  jest.mocked(useLibrariesGlobalSearch).mockReturnValue(createSearchResult())
  jest.mocked(useJavaClassesGlobalSearch).mockReturnValue(createSearchResult())
})

// Disabling libraries redirects either library tab to operations and disables both library search hooks.
test.each(['libraries', 'java-api'] as const)('falls back to operations when %s is disabled', tab => {
  jest.mocked(useGlobalSearchActiveTab).mockReturnValue(tab)
  jest.mocked(useLibrariesEnabled).mockReturnValue(false)
  const markup = renderToStaticMarkup(createElement(SearchResults))
  expect(markup).not.toContain('LibrariesTabButton')
  expect(markup).not.toContain('JavaApiTabButton')
  expect(markup).toContain('NoOperationsPlaceholder')
  expect(jest.mocked(useOperationsGlobalSearch).mock.calls.at(-1)?.[0].enabled).toBe(true)
  expect(jest.mocked(useLibrariesGlobalSearch).mock.calls.at(-1)?.[0].enabled).toBe(false)
  expect(jest.mocked(useJavaClassesGlobalSearch).mock.calls.at(-1)?.[0].enabled).toBe(false)
})

test('shows all five tabs when libraries are enabled', () => {
  jest.mocked(useGlobalSearchActiveTab).mockReturnValue('libraries')
  const markup = renderToStaticMarkup(createElement(SearchResults))
  for (
    const testId of [
      'ApiOperationsTabButton',
      'DocumentsTabButton',
      'PackagesTabButton',
      'LibrariesTabButton',
      'JavaApiTabButton',
    ]
  ) {
    expect(markup).toContain(`data-testid="${testId}"`)
  }
})

// Library and Java API panels apply the same search, placeholder, and pagination rules.
describe.each([
  {
    tab: 'libraries' as const,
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
    tab: 'java-api' as const,
    hook: useJavaClassesGlobalSearch,
    empty: 'NoJavaApiPlaceholder',
    workspace: 'SelectWorkspaceForJavaApiPlaceholder',
    results: 'Java results',
    data: { classes: [{ libraryId: 'w.lib', version: '1', classId: 'Example', qualifiedName: 'org.Example' }] },
  },
])('$tab panel', ({ tab, hook, empty, workspace, results, data }) => {
  beforeEach(() => jest.mocked(useGlobalSearchActiveTab).mockReturnValue(tab))

  // Only the active tab receives an enabled search; both hooks receive the current workspace and text.
  test('enables only the selected search with workspace and text filters', () => {
    const markup = renderToStaticMarkup(createElement(SearchResults))
    expect(markup).toContain(empty)
    expect(jest.mocked(useLibrariesGlobalSearch).mock.calls.at(-1)?.[0]).toEqual({
      workspace: 'workspace',
      textFilter: 'Example',
      enabled: tab === 'libraries',
    })
    expect(jest.mocked(useJavaClassesGlobalSearch).mock.calls.at(-1)?.[0]).toEqual({
      workspace: 'workspace',
      textFilter: 'Example',
      enabled: tab === 'java-api',
    })
  })

  // Search requires a top-level workspace; missing and nested workspaces display the selection prompt.
  test.each(
    [
      ['missing', undefined],
      ['nested', 'w.child'],
    ] as const,
  )('requests workspace selection when the workspace is %s', (_case, value) => {
    mockWorkspace = value
    expect(renderToStaticMarkup(createElement(SearchResults))).toContain(workspace)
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

  test('shows available results', () => {
    jest.mocked(hook).mockReturnValue({ ...createSearchResult(), ...data })
    expect(renderToStaticMarkup(createElement(SearchResults))).toContain(results)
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
    const list = tab === 'libraries' ? LibrarySearchList : JavaClassSearchList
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
    expect(renderToStaticMarkup(createElement(SearchResults))).toContain(
      tab === 'libraries' ? 'No libraries to display' : 'No Java API items to display',
    )
  })
})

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
