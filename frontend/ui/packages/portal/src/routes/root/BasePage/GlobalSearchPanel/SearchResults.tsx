import { type FC, type ReactNode, memo, useState } from 'react'
import { Alert, Box, Button, Tab } from '@mui/material'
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

import { type GlobalSearchPanelDetails, APPLY_GLOBAL_SEARCH_FILTERS } from '@portal/routes/EventBusProvider'
import { type Level, type SearchCriteria, DOCUMENT_LEVEL, OPERATION_LEVEL, PACKAGE_LEVEL } from '@portal/entities/global-search'
import { useLibrariesEnabled } from '@portal/routes/root/useLibrariesEnabled'
import {
  type SearchResultTab,
  DOCUMENTS_TAB,
  LIBRARIES_TAB,
  JAVA_API_TAB,
  OPERATIONS_TAB,
  PACKAGES_TAB,
  useGlobalSearchActiveTab,
  useGlobalSearchText,
  useSetGlobalSearchActiveTab,
  useSetGlobalSearchText,
} from './GlobalSearchTextProvider'
import { useLibrariesGlobalSearch } from './api/useLibrariesGlobalSearch'
import { useJavaClassesGlobalSearch } from './api/useJavaClassesGlobalSearch'
import { normalizeTopLevelWorkspace } from './api/libraryGlobalSearch'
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

export const SearchResults: FC = memo(() => {
  const searchText = useGlobalSearchText()
  const setSearchText = useSetGlobalSearchText()

  const activeTab = useGlobalSearchActiveTab()
  const librariesEnabled = useLibrariesEnabled()
  const effectiveActiveTab = !librariesEnabled && (activeTab === LIBRARIES_TAB || activeTab === JAVA_API_TAB)
    ? OPERATIONS_TAB
    : activeTab
  const setActiveTab = useSetGlobalSearchActiveTab()

  const [filters, setFilters] = useState<Omit<SearchCriteria, 'searchString'>>()
  useEvent(APPLY_GLOBAL_SEARCH_FILTERS, ({
    detail: {
      filters,
    },
  }: CustomEvent<GlobalSearchPanelDetails>): void => {
    filters && setFilters(getOptionalBody(filters))
  })

  const currentLevel = SEARCH_LEVEL_MAP[effectiveActiveTab]
  const librariesSearch = useLibrariesGlobalSearch({
    workspace: filters?.workspace,
    textFilter: searchText,
    enabled: effectiveActiveTab === LIBRARIES_TAB,
  })
  const javaClassesSearch = useJavaClassesGlobalSearch({
    workspace: filters?.workspace,
    textFilter: searchText,
    enabled: effectiveActiveTab === JAVA_API_TAB,
  })

  const [{ contractElements }, isInitialOperationsLoading, fetchNextOperationsPage, isNextOperationsPageFetching, hasNextOperationsPage] = useOperationsGlobalSearch(
    filters
      ? { criteria: { ...filters, searchString: searchText }, enabled: currentLevel === OPERATION_LEVEL }
      : { criteria: { searchString: searchText }, enabled: currentLevel === OPERATION_LEVEL },
  )

  const [{ documents }, isInitialDocumentsLoading, fetchNextDocumentsPage, isNextDocumentsPageFetching, hasNextDocumentsPage] = useDocumentsGlobalSearch(
    filters
      ? { criteria: { ...filters, searchString: searchText }, enabled: currentLevel === DOCUMENT_LEVEL }
      : { criteria: { searchString: searchText }, enabled: currentLevel === DOCUMENT_LEVEL },
  )

  const [{ packages }, isInitialPackagesLoading, fetchNextPackagesPage, isNextPackagesPageFetching, hasNextPackagesPage] = usePackagesGlobalSearch(
    filters
      ? { criteria: { ...filters, searchString: searchText }, enabled: currentLevel === PACKAGE_LEVEL }
      : { criteria: { searchString: searchText }, enabled: currentLevel === PACKAGE_LEVEL },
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

      <TabContext value={effectiveActiveTab}>
        <TabList
          variant="scrollable"
          scrollButtons="auto"
          sx={{ mt: 1, mb: 1, gridArea: 'tabs' }}
          onChange={(_, value) => setActiveTab(value)}
        >
          <Tab
            label={
              <SearchResultTabLabel
                key={OPERATION_LEVEL}
                label="Contract Elements"
                count={contractElements.length}
                isLoading={isInitialOperationsLoading}
              />
            }
            value={OPERATIONS_TAB}
            data-testid="ApiOperationsTabButton"
          />
          <Tab
            label={
              <SearchResultTabLabel
                key={DOCUMENT_LEVEL}
                label="Documents"
                count={documents.length}
                isLoading={isInitialDocumentsLoading}
              />
            }
            value={DOCUMENTS_TAB}
            data-testid="DocumentsTabButton"
          />
          <Tab
            label={
              <SearchResultTabLabel
                key={PACKAGE_LEVEL}
                label="Packages"
                count={packages.length}
                isLoading={isInitialPackagesLoading}
              />
            }
            value={PACKAGES_TAB}
            data-testid="PackagesTabButton"
          />
          {librariesEnabled && (
            <Tab
              label={
                <SearchResultTabLabel
                  label="Libraries"
                  count={librariesSearch.libraries.length}
                  isLoading={librariesSearch.isLoading}
                />
              }
              value={LIBRARIES_TAB}
              data-testid="LibrariesTabButton"
            />
          )}
          {librariesEnabled && (
            <Tab
              label={
                <SearchResultTabLabel
                  label="Java API"
                  count={javaClassesSearch.classes.length}
                  isLoading={javaClassesSearch.isLoading}
                />
              }
              value={JAVA_API_TAB}
              data-testid="JavaApiTabButton"
            />
          )}
        </TabList>


        <TabPanel sx={tabPanelStyle} value={OPERATIONS_TAB}>
          {
            isInitialOperationsLoading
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
        </TabPanel>


        <TabPanel sx={tabPanelStyle} value={DOCUMENTS_TAB}>
          {
            isInitialDocumentsLoading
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
        </TabPanel>


        <TabPanel sx={tabPanelStyle} value={PACKAGES_TAB}>
          {
            isInitialPackagesLoading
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
        </TabPanel>

        {librariesEnabled && (
          <TabPanel sx={tabPanelStyle} value={LIBRARIES_TAB}>
            <LibrarySearchTabContent
              hasWorkspace={hasTopLevelWorkspace}
              hasSearchText={hasSearchText}
              hasResults={hasLibraries}
              isLoading={librariesSearch.isLoading}
              error={librariesSearch.error}
              onRetry={() => {
                if (hasLibraries && librariesSearch.isFetchNextPageError) {
                  void librariesSearch.fetchNextPage()
                } else {
                  void librariesSearch.refetch()
                }
              }}
              workspaceMessage="Select a workspace in Filters to search libraries"
              workspaceTestId="SelectWorkspaceForLibrariesPlaceholder"
              emptyMessage="No libraries to display"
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
          </TabPanel>
        )}
        {librariesEnabled && (
          <TabPanel sx={tabPanelStyle} value={JAVA_API_TAB}>
            <LibrarySearchTabContent
              hasWorkspace={hasTopLevelWorkspace}
              hasSearchText={hasSearchText}
              hasResults={hasJavaClasses}
              isLoading={javaClassesSearch.isLoading}
              error={javaClassesSearch.error}
              onRetry={() => {
                if (hasJavaClasses && javaClassesSearch.isFetchNextPageError) {
                  void javaClassesSearch.fetchNextPage()
                } else {
                  void javaClassesSearch.refetch()
                }
              }}
              workspaceMessage="Select a workspace in Filters to search Java API"
              workspaceTestId="SelectWorkspaceForJavaApiPlaceholder"
              emptyMessage="No Java API items to display"
              emptyTestId="NoJavaApiPlaceholder"
            >
              <JavaClassSearchList
                value={javaClassesSearch.classes}
                searchText={searchText}
                fetchNextPage={javaClassesSearch.fetchNextPage}
                isNextPageFetching={javaClassesSearch.isFetchingNextPage}
                hasNextPage={javaClassesSearch.hasNextPage && !javaClassesSearch.error}
              />
            </LibrarySearchTabContent>
          </TabPanel>
        )}
      </TabContext>
    </Box>
  )
})

SearchResults.displayName = 'SearchResults'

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
  if (error && !hasResults) {
    return (
      <Alert
        severity="error"
        action={<Button color="inherit" size="small" onClick={onRetry}>Retry</Button>}
      >
        {error.message}
      </Alert>
    )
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
        {error && (
          <Alert
            severity="error"
            action={<Button color="inherit" size="small" onClick={onRetry}>Retry</Button>}
          >
            {error.message}
          </Alert>
        )}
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

const tabPanelStyle = { height: '100%', width: '100%', overflow: 'scroll', pr: 1, gridArea: 'content' }

const SEARCH_LEVEL_MAP: Partial<Record<SearchResultTab, Level>> = {
  [PACKAGES_TAB]: PACKAGE_LEVEL,
  [OPERATIONS_TAB]: OPERATION_LEVEL,
  [DOCUMENTS_TAB]: DOCUMENT_LEVEL,
}
