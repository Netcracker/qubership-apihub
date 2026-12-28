import { type FC, type ReactNode, memo, useState } from 'react'
import { Box, styled, Tab } from '@mui/material'
import { useEvent } from 'react-use'
import { TabContext, TabList, TabPanel } from '@mui/lab'

import { getOptionalBody } from '@netcracker/qubership-apihub-ui-shared/utils/request-bodies'
import { SearchBar } from '@netcracker/qubership-apihub-ui-shared/components/SearchBar'
import { isNotEmpty } from '@netcracker/qubership-apihub-ui-shared/utils/arrays'
import {
  CONTENT_PLACEHOLDER_AREA,
  NO_SEARCH_RESULTS,
  Placeholder,
} from '@netcracker/qubership-apihub-ui-shared/components/Placeholder'
import { useLibrariesBackendEnabled } from '@netcracker/qubership-apihub-ui-shared/features/system-extensions/useSystemExtensions'

import { LibraryErrorAlert } from '@portal/routes/root/LibraryPage/LibraryErrorAlert'
import { type GlobalSearchPanelDetails, APPLY_GLOBAL_SEARCH_FILTERS } from '@portal/routes/EventBusProvider'
import { isJavaApiContract, type SearchCriteria } from '@portal/entities/global-search'
import { normalizeTopLevelWorkspace } from '@portal/routes/root/BasePage/GlobalSearchPanel/api/libraryGlobalSearch'
import { useJavaClassesGlobalSearch } from '@portal/routes/root/BasePage/GlobalSearchPanel/api/useJavaClassesGlobalSearch'
import { useLibrariesGlobalSearch } from '@portal/routes/root/BasePage/GlobalSearchPanel/api/useLibrariesGlobalSearch'

import {
  DOCUMENTS_TAB,
  OPERATIONS_TAB,
  PACKAGES_TAB,
  useGlobalSearchActiveTab,
  useGlobalSearchText,
  useSetGlobalSearchActiveTab,
  useSetGlobalSearchText,
} from './GlobalSearchTextProvider'
import { LibrarySearchList } from './LibrarySearchList'
import { JavaClassSearchList } from './JavaClassSearchList'
import { SearchResultTabLabel } from './SearchResultTabLabel'
import { useOperationsGlobalSearch } from './useOperationsGlobalSearch'
import { useDocumentsGlobalSearch } from './useDocumentsGlobalSearch'
import { usePackagesGlobalSearch } from './usePackagesGlobalSearch'
import { ContractElementSearchList } from './ContractElementSearchList'
import { DocumentSearchList } from './DocumentSearchList'
import { PackageSearchList } from './PackageSearchList'
import { SearchResultSkeleton } from './SearchResultSkeleton'

type LibrarySearchTabContentProps = {
  hasWorkspace: boolean
  hasSearchText: boolean
  hasResults: boolean
  isLoading: boolean
  error: Error | null
  onRetry: () => void
  workspaceMessage: string
  workspaceTestId: string
  emptyMessage: string
  emptyTestId: string
  children: ReactNode
}

export const SearchResults: FC = memo(() => {
  const searchText = useGlobalSearchText()
  const setSearchText = useSetGlobalSearchText()

  const activeTab = useGlobalSearchActiveTab()
  const librariesEnabled = useLibrariesBackendEnabled()
  const setActiveTab = useSetGlobalSearchActiveTab()

  const [filters, setFilters] = useState<Omit<SearchCriteria, 'searchString'>>()
  useEvent(APPLY_GLOBAL_SEARCH_FILTERS, ({
    detail: {
      filters,
    },
  }: CustomEvent<GlobalSearchPanelDetails>): void => {
    filters && setFilters(getOptionalBody(filters))
  })

  const hasJavaApiContract = isJavaApiContract(filters?.apiContract)
  const isJavaApiSearch = librariesEnabled && hasJavaApiContract
  // When the extension is disabled, wait for the filters to reset to REST.
  const isPortalSearch = !hasJavaApiContract
  const criteria = { ...filters, searchString: searchText }

  const librariesSearch = useLibrariesGlobalSearch({
    workspace: filters?.workspace,
    textFilter: searchText,
    enabled: isJavaApiSearch && activeTab === PACKAGES_TAB,
  })
  const javaClassesSearch = useJavaClassesGlobalSearch({
    workspace: filters?.workspace,
    libraryId: filters?.packageIds?.[0],
    version: filters?.versions?.[0],
    textFilter: searchText,
    enabled: isJavaApiSearch && activeTab === OPERATIONS_TAB,
  })

  const [{ contractElements }, isInitialOperationsLoading, fetchNextOperationsPage, isNextOperationsPageFetching, hasNextOperationsPage] = useOperationsGlobalSearch(
    { criteria: criteria, enabled: isPortalSearch && activeTab === OPERATIONS_TAB },
  )

  const [{ documents }, isInitialDocumentsLoading, fetchNextDocumentsPage, isNextDocumentsPageFetching, hasNextDocumentsPage] = useDocumentsGlobalSearch(
    { criteria: criteria, enabled: isPortalSearch && activeTab === DOCUMENTS_TAB },
  )

  const [{ packages }, isInitialPackagesLoading, fetchNextPackagesPage, isNextPackagesPageFetching, hasNextPackagesPage] = usePackagesGlobalSearch(
    { criteria: criteria, enabled: isPortalSearch && activeTab === PACKAGES_TAB },
  )

  const hasTopLevelWorkspace = !!normalizeTopLevelWorkspace(filters?.workspace)
  const hasSearchText = !!searchText.trim()
  const hasLibraries = isNotEmpty(librariesSearch.libraries)
  const hasJavaClasses = isNotEmpty(javaClassesSearch.classes)

  return (
    <Box
      height="100%"
      width="100%"
      overflow="hidden"
      display="grid"
      gridTemplateRows="auto auto 1fr"
      gridTemplateAreas="
        'searchBar'
        'tabs'
        'content'
    "
    >
      <Box gridArea="searchBar">
        <SearchBar
          value={searchText}
          inputProps={{
            style: {
              padding: '12px',
            },
          }}
          onValueChange={setSearchText}
        />
      </Box>

      <TabContext value={activeTab}>
        <TabList
          variant="scrollable"
          scrollButtons="auto"
          sx={{ mt: 1, mb: 1, gridArea: 'tabs' }}
          onChange={(_, value) => setActiveTab(value)}
        >
          <Tab
            label={
              <SearchResultTabLabel
                label="Contract Elements"
                count={isJavaApiSearch ? javaClassesSearch.classes.length : contractElements.length}
                isLoading={isJavaApiSearch ? javaClassesSearch.isLoading : isInitialOperationsLoading}
              />
            }
            value={OPERATIONS_TAB}
            data-testid="ApiOperationsTabButton"
          />
          <Tab
            label={
              <SearchResultTabLabel
                label="Documents"
                count={isJavaApiSearch ? 0 : documents.length}
                isLoading={!isJavaApiSearch && isInitialDocumentsLoading}
              />
            }
            value={DOCUMENTS_TAB}
            data-testid="DocumentsTabButton"
          />
          <Tab
            label={
              <SearchResultTabLabel
                label="Packages"
                count={isJavaApiSearch ? librariesSearch.libraries.length : packages.length}
                isLoading={isJavaApiSearch ? librariesSearch.isLoading : isInitialPackagesLoading}
              />
            }
            value={PACKAGES_TAB}
            data-testid="PackagesTabButton"
          />
        </TabList>

        <SearchTabPanel value={OPERATIONS_TAB}>
          {isJavaApiSearch
            ? <LibrarySearchTabContent
              hasWorkspace={hasTopLevelWorkspace}
              hasSearchText={hasSearchText}
              hasResults={hasJavaClasses}
              isLoading={javaClassesSearch.isLoading}
              error={javaClassesSearch.error}
              onRetry={() => retryLibrarySearch(javaClassesSearch, hasJavaClasses)}
              workspaceMessage="Select a workspace in Filters to search Java API"
              workspaceTestId="SelectWorkspaceForJavaApiPlaceholder"
              emptyMessage="No API Reference to display"
              emptyTestId="NoJavaApiPlaceholder"
            >
              <JavaClassSearchList
                value={javaClassesSearch.classes}
                searchText={searchText}
                workspaceName={filters?.workspaceName}
                fetchNextPage={javaClassesSearch.fetchNextPage}
                isNextPageFetching={javaClassesSearch.isFetchingNextPage}
                hasNextPage={javaClassesSearch.hasNextPage && !javaClassesSearch.error}
              />
            </LibrarySearchTabContent>
            : isInitialOperationsLoading
              ? <SearchResultSkeleton/>
              : isNotEmpty(contractElements)
                ? <ContractElementSearchList
                  value={contractElements}
                  searchText={searchText}
                  fetchNextPage={fetchNextOperationsPage}
                  isNextPageFetching={isNextOperationsPageFetching}
                  hasNextPage={hasNextOperationsPage}
                />
                : <Placeholder
                  invisible={isNotEmpty(contractElements)}
                  area={CONTENT_PLACEHOLDER_AREA}
                  message={searchText ? NO_SEARCH_RESULTS : 'No contract elements to display'}
                  data-testid="NoOperationsPlaceholder"
                />
          }
        </SearchTabPanel>

        <SearchTabPanel value={DOCUMENTS_TAB}>
          {isJavaApiSearch
            ? <Placeholder
              invisible={false}
              area={CONTENT_PLACEHOLDER_AREA}
              message="No documents to display"
              data-testid="NoDocumentsPlaceholder"
            />
            : isInitialDocumentsLoading
              ? <SearchResultSkeleton/>
              : isNotEmpty(documents)
                ? <DocumentSearchList
                  value={documents}
                  searchText={searchText}
                  fetchNextPage={fetchNextDocumentsPage}
                  isNextPageFetching={isNextDocumentsPageFetching}
                  hasNextPage={hasNextDocumentsPage}
                />
                : <Placeholder
                  invisible={isNotEmpty(documents)}
                  area={CONTENT_PLACEHOLDER_AREA}
                  message={searchText ? NO_SEARCH_RESULTS : 'No documents to display'}
                  data-testid="NoDocumentsPlaceholder"
                />
          }
        </SearchTabPanel>

        <SearchTabPanel value={PACKAGES_TAB}>
          {isJavaApiSearch
            ? <LibrarySearchTabContent
              hasWorkspace={hasTopLevelWorkspace}
              hasSearchText={hasSearchText}
              hasResults={hasLibraries}
              isLoading={librariesSearch.isLoading}
              error={librariesSearch.error}
              onRetry={() => retryLibrarySearch(librariesSearch, hasLibraries)}
              workspaceMessage="Select a workspace in Filters to search libraries and dashboards"
              workspaceTestId="SelectWorkspaceForLibrariesPlaceholder"
              emptyMessage="No libraries or dashboards to display"
              emptyTestId="NoLibrariesPlaceholder"
            >
              <LibrarySearchList
                value={librariesSearch.libraries}
                searchText={searchText}
                fetchNextPage={librariesSearch.fetchNextPage}
                isNextPageFetching={librariesSearch.isFetchingNextPage}
                hasNextPage={librariesSearch.hasNextPage && !librariesSearch.error}
              />
            </LibrarySearchTabContent>
            : isInitialPackagesLoading
              ? <SearchResultSkeleton/>
              : isNotEmpty(packages)
                ? <PackageSearchList
                  value={packages}
                  searchText={searchText}
                  fetchNextPage={fetchNextPackagesPage}
                  isNextPageFetching={isNextPackagesPageFetching}
                  hasNextPage={hasNextPackagesPage}
                />
                : <Placeholder
                  invisible={isNotEmpty(packages)}
                  area={CONTENT_PLACEHOLDER_AREA}
                  message={searchText ? NO_SEARCH_RESULTS : 'No packages to display'}
                  data-testid="NoPackagesPlaceholder"
                />
          }
        </SearchTabPanel>
      </TabContext>
    </Box>
  )
})

SearchResults.displayName = 'SearchResults'

const LibrarySearchTabContent: FC<LibrarySearchTabContentProps> = ({
  hasWorkspace,
  hasSearchText,
  hasResults,
  isLoading,
  error,
  onRetry,
  workspaceMessage,
  workspaceTestId,
  emptyMessage,
  emptyTestId,
  children,
}) => {
  const errorAlert = error && <LibraryErrorAlert message={error.message} onRetry={onRetry} />
  if (error && !hasResults) {
    return errorAlert
  }
  if (!hasWorkspace) {
    return (
      <Placeholder
        invisible={false}
        area={CONTENT_PLACEHOLDER_AREA}
        message={workspaceMessage}
        data-testid={workspaceTestId}
      />
    )
  }
  if (isLoading) {
    return <SearchResultSkeleton />
  }
  if (hasResults) {
    return (
      <>
        {children}
        {errorAlert}
      </>
    )
  }
  return (
    <Placeholder
      invisible={false}
      area={CONTENT_PLACEHOLDER_AREA}
      message={hasSearchText ? NO_SEARCH_RESULTS : emptyMessage}
      data-testid={emptyTestId}
    />
  )
}

LibrarySearchTabContent.displayName = 'LibrarySearchTabContent'

const SearchTabPanel = styled(TabPanel)(({ theme }) => ({
  height: '100%',
  width: '100%',
  overflow: 'scroll',
  paddingRight: theme.spacing(1),
  gridArea: 'content',
}))

function retryLibrarySearch(
  search: { isFetchNextPageError: boolean; fetchNextPage: () => unknown; refetch: () => unknown },
  hasResults: boolean,
): void {
  if (hasResults && search.isFetchNextPageError) {
    void search.fetchNextPage()
  } else {
    void search.refetch()
  }
}
