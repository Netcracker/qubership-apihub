import { Stack, styled } from '@mui/material'
import { type FC, useRef } from 'react'

import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { useIntersectionObserver } from '@netcracker/qubership-apihub-ui-shared/hooks/common/useIntersectionObserver'
import { DashboardIcon } from '@netcracker/qubership-apihub-ui-shared/icons/DashboardIcon'

import { CatalogItemKinds, type LibrarySearchResultDto } from '@portal/entities/libraries'
import { getDashboardPath } from '@portal/routes/root/LibraryDashboardPage/dashboardPaths'
import { getLibraryPath } from '@portal/routes/root/LibraryPage/LibraryVersionPage/libraryVersion'

import { ResultCommonHeader } from './ResultCommonHeader'
import {
  SearchResultListRoot,
  SearchResultListSentinel,
  SearchResultMetaLine,
  SearchResultRowRoot,
} from './SearchResultRowLayout'

type LibrarySearchListProps = {
  value: LibrarySearchResultDto[]
  searchText: string
  fetchNextPage?: () => void
  isNextPageFetching?: boolean
  hasNextPage?: boolean
}

export const LibrarySearchList: FC<LibrarySearchListProps> = ({
  value,
  searchText,
  fetchNextPage,
  isNextPageFetching,
  hasNextPage,
}) => {
  const ref = useRef<HTMLDivElement>(null)
  useIntersectionObserver(ref, isNextPageFetching, hasNextPage, fetchNextPage)

  return (
    <SearchResultListRoot>
      {value.map(({ kind, libraryId, name, coordinatesKey, repository, language }) => (
        <SearchResultRowRoot key={libraryId} data-testid="SearchResultRow">
          <ResultCommonHeader
            url={kind === CatalogItemKinds.DASHBOARD ? getDashboardPath(libraryId) : getLibraryPath(libraryId)}
            title={name}
            parents={[]}
            searchText={searchText}
          />
          {kind === CatalogItemKinds.DASHBOARD
            ? (
              <DashboardMetaRow direction="row" spacing={1} alignItems="center">
                <DashboardIcon />
                <SearchResultMetaLine label="Library Dashboard" value={libraryId} searchText={searchText} />
              </DashboardMetaRow>
            )
            : (
              <>
                <SearchResultMetaLine label="Library" value={libraryId} searchText={searchText} />
                {coordinatesKey && (
                  <SearchResultMetaLine label="Coordinates" value={coordinatesKey} searchText={searchText} />
                )}
                {repository && <SearchResultMetaLine label="Repository" value={repository} searchText={searchText} />}
                {language && <SearchResultMetaLine label="Language" value={language} searchText={searchText} />}
              </>
            )}
        </SearchResultRowRoot>
      ))}
      {hasNextPage && (
        <SearchResultListSentinel ref={ref}>
          <LoadingIndicator />
        </SearchResultListSentinel>
      )}
    </SearchResultListRoot>
  )
}

LibrarySearchList.displayName = 'LibrarySearchList'

const DashboardMetaRow = styled(Stack)({ minWidth: 0 })
