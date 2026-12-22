import { type FC, useRef } from 'react'
import { Chip, styled } from '@mui/material'
import { Marker } from 'react-mark.js'

import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { useIntersectionObserver } from '@netcracker/qubership-apihub-ui-shared/hooks/common/useIntersectionObserver'

import type { JavaClassSearchResultDto } from '@portal/entities/libraries'
import { getLibraryJavaClassPath } from '@portal/routes/root/LibraryPage/LibraryVersionPage/libraryVersion'
import { GLOBAL_SEARCH_PANEL, useSidePanel } from '../PanelManager/SidePanelManager'
import {
  SearchResultListRoot,
  SearchResultListSentinel,
  SearchResultMetaLine,
  SearchResultPrimaryTitle,
  SearchResultRowRoot,
  SearchResultRowSection,
} from './SearchResultRowLayout'

type JavaClassSearchListProps = {
  value: JavaClassSearchResultDto[]
  searchText: string
  fetchNextPage?: () => void
  isNextPageFetching?: boolean
  hasNextPage?: boolean
}

export const JavaClassSearchList: FC<JavaClassSearchListProps> = ({
  value, searchText, fetchNextPage, isNextPageFetching, hasNextPage,
}) => {
  const ref = useRef<HTMLDivElement>(null)
  useIntersectionObserver(ref, isNextPageFetching, hasNextPage, fetchNextPage)
  const { closePanel } = useSidePanel(GLOBAL_SEARCH_PANEL)

  return (
    <SearchResultListRoot>
      {value.map(({ libraryId, version, classId, qualifiedName, packageName, kind, methodId, signature }) => (
        <SearchResultRowRoot key={`${libraryId}:${version}:${classId}:${methodId ?? ''}:${signature ?? ''}`} data-testid="SearchResultRow">
          <Marker mark={searchText}>
            <SearchResultRowSection>
              <JavaClassTitle>
                <SearchResultPrimaryTitle
                  url={getLibraryJavaClassPath(libraryId, version, classId)}
                  title={qualifiedName}
                  onLinkClick={closePanel}
                />
              </JavaClassTitle>
              {kind && <Chip size="small" label={kind} />}
            </SearchResultRowSection>
          </Marker>
          <SearchResultMetaLine label="Library" value={libraryId} searchText={searchText} />
          <SearchResultMetaLine label="Version" value={version} searchText={searchText} />
          {packageName && <SearchResultMetaLine label="Package" value={packageName} searchText={searchText} />}
          {(signature || methodId) && (
            <SearchResultMetaLine label="Signature" value={signature || methodId || ''} searchText={searchText} />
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

JavaClassSearchList.displayName = 'JavaClassSearchList'

const JavaClassTitle = styled(SearchResultRowSection)({
  minWidth: 0,
  flex: 1,
})
