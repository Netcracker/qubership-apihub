import { Stack } from '@mui/material'
import { type FC, useRef } from 'react'
import { generatePath } from 'react-router'

import { DashboardIcon } from '@netcracker/qubership-apihub-ui-shared/icons/DashboardIcon'
import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { useIntersectionObserver } from '@netcracker/qubership-apihub-ui-shared/hooks/common/useIntersectionObserver'

import { getDashboardPath } from '../../LibraryDashboardPage/dashboardPaths'
import type { LibrarySearchResultDto } from '@portal/entities/libraries'
import { LIBRARY_PAGE_PATH_PATTERN } from '@portal/routes'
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
            url={kind === 'dashboard'
              ? getDashboardPath(libraryId)
              : generatePath(LIBRARY_PAGE_PATH_PATTERN, { libraryId: libraryId })}
            title={name}
            parents={[]}
            searchText={searchText}
          />
          {kind === 'dashboard'
            ? (
              <Stack direction="row" spacing={1} alignItems="center">
                <DashboardIcon />
                <SearchResultMetaLine label="Library Dashboard" value={libraryId} searchText={searchText} />
              </Stack>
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
