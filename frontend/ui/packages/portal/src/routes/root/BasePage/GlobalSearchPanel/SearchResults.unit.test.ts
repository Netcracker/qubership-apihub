import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Button, type ButtonProps } from '@mui/material'
import { TabList, type TabListProps } from '@mui/lab'

import { useLibrariesEnabled } from '@portal/routes/root/useLibrariesEnabled'
import { useGlobalSearchActiveTab, useGlobalSearchText } from './GlobalSearchTextProvider'
import { useLibrariesGlobalSearch } from './api/useLibrariesGlobalSearch'
import { useJavaClassesGlobalSearch } from './api/useJavaClassesGlobalSearch'
import { useOperationsGlobalSearch } from './useOperationsGlobalSearch'
import { SearchResults } from './SearchResults'
import { LibrarySearchList } from './LibrarySearchList'
import { JavaClassSearchList } from './JavaClassSearchList'

jest.mock('@mui/material', () => ({
  ...jest.requireActual('@mui/material'),
  Button: jest.fn((props: ButtonProps) => createElement('button', {}, props.children)),
}))
jest.mock('@mui/lab', () => {
  const actual = jest.requireActual('@mui/lab')
  return { ...actual, TabList: jest.fn((props: TabListProps) => createElement(actual.TabList, props)) }
})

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

test('keeps all five tabs reachable with automatic scroll buttons', () => {
  jest.mocked(useGlobalSearchActiveTab).mockReturnValue('libraries')
  renderToStaticMarkup(createElement(SearchResults))
  expect(jest.mocked(TabList).mock.calls.at(-1)?.[0]).toMatchObject({
    variant: 'scrollable',
    scrollButtons: 'auto',
  })
})

describe.each([
  {
    tab: 'libraries' as const,
    hook: useLibrariesGlobalSearch,
    empty: 'NoLibrariesPlaceholder',
    workspace: 'SelectWorkspaceForLibrariesPlaceholder',
    results: 'Library results',
    data: { libraries: [{ libraryId: 'w.lib', name: 'Example' }] },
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

  test.each([undefined, 'w.child'])('requests workspace selection for %p', value => {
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

  test('preserves loaded results after a page error and retries only on request', () => {
    const fetchNextPage = jest.fn()
    jest.mocked(hook).mockReturnValue({
      ...createSearchResult(), ...data,
      error: new Error('Next page failed'),
      hasNextPage: true,
      fetchNextPage: fetchNextPage,
    })
    const markup = renderToStaticMarkup(createElement(SearchResults))
    expect(markup).toContain(results)
    expect(markup).toContain('role="alert"')
    expect(markup).toContain('Next page failed')
    expect(markup).toContain('Retry')
    expect(markup.indexOf(results)).toBeLessThan(markup.indexOf('role="alert"'))
    const list = tab === 'libraries' ? LibrarySearchList : JavaClassSearchList
    expect(jest.mocked(list).mock.calls.at(-1)?.[0].hasNextPage).toBe(false)
    expect(fetchNextPage).not.toHaveBeenCalled()
    const retry = jest.mocked(Button).mock.calls.find(([props]) => props.children === 'Retry')?.[0]
    expect(retry).toMatchObject({ color: 'inherit', size: 'small' })
    retry?.onClick?.({} as Parameters<NonNullable<ButtonProps['onClick']>>[0])
    expect(fetchNextPage).toHaveBeenCalledTimes(1)
  })

  test('uses the default empty message for whitespace searches', () => {
    jest.mocked(useGlobalSearchText).mockReturnValue('   ')
    expect(renderToStaticMarkup(createElement(SearchResults))).toContain(
      tab === 'libraries' ? 'No libraries to display' : 'No Java API items to display',
    )
  })
})

function createSearchResult(): ReturnType<typeof useLibrariesGlobalSearch> & ReturnType<typeof useJavaClassesGlobalSearch> {
  return {
    libraries: [],
    classes: [],
    isLoading: false,
    isFetchingNextPage: false,
    hasNextPage: false,
    error: null,
    fetchNextPage: jest.fn(),
  }
}
