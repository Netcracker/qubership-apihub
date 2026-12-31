import { styled } from '@mui/material'
import { type FC, useRef } from 'react'
import { Marker } from 'react-mark.js'

import { JavaElementIcon } from '@netcracker/qubership-apihub-api-doc-viewer'
import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { useIntersectionObserver } from '@netcracker/qubership-apihub-ui-shared/hooks/common/useIntersectionObserver'

import type { JavaClassSearchResultDto } from '@portal/entities/libraries'
import { GLOBAL_SEARCH_PANEL, useSidePanel } from '@portal/routes/root/BasePage/PanelManager/SidePanelManager'
import { JavaPackageChip } from '@portal/routes/root/LibraryPage/LibraryVersionPage/javaapi/JavaPackageChip'
import {
  LIBRARY_CLASS_TYPE_KINDS,
  splitLibraryClassName,
} from '@portal/routes/root/LibraryPage/LibraryVersionPage/javaapi/libraryClassPresentation'
import { getLibraryJavaClassPath } from '@portal/routes/root/LibraryPage/LibraryVersionPage/libraryVersion'

import {
  SearchResultBreadcrumbs,
  SearchResultListRoot,
  SearchResultListSentinel,
  SearchResultMetaLine,
  SearchResultPrimaryTitle,
  SearchResultRowRoot,
  SearchResultRowSection,
} from './SearchResultRowLayout'

type JavaClassSearchListProps = {
  value: JavaClassSearchResultDto[]
  workspaceName?: string
  searchText: string
  fetchNextPage?: () => void
  isNextPageFetching?: boolean
  hasNextPage?: boolean
}

export const JavaClassSearchList: FC<JavaClassSearchListProps> = ({
  value,
  workspaceName,
  searchText,
  fetchNextPage,
  isNextPageFetching,
  hasNextPage,
}) => {
  const ref = useRef<HTMLDivElement>(null)
  useIntersectionObserver(ref, isNextPageFetching, hasNextPage, fetchNextPage)
  const { closePanel } = useSidePanel(GLOBAL_SEARCH_PANEL)

  return (
    <SearchResultListRoot>
      {value.map(({ libraryId, version, classId, qualifiedName, packageName, kind, methodId, signature }) => {
        const className = splitLibraryClassName(classId)
        const resolvedPackageName = packageName || className.packageName
        const methodMatch = signature || methodId
        const breadcrumbs = [workspaceName, libraryId, version].filter(Boolean).join(' / ')

        return (
          <JavaClassResultRow
            key={`${libraryId}:${version}:${classId}:${methodId ?? ''}:${signature ?? ''}`}
            data-testid="SearchResultRow"
          >
            <SearchResultBreadcrumbs breadcrumbs={breadcrumbs} />
            <JavaClassTitleRow>
              <JavaElementIcon
                kind={kind && Object.hasOwn(LIBRARY_CLASS_TYPE_KINDS, kind) ? LIBRARY_CLASS_TYPE_KINDS[kind] : 'CLASS'}
              />
              <JavaClassTitleMarker mark={searchText}>
                <SearchResultPrimaryTitle
                  url={getLibraryJavaClassPath(libraryId, version, classId)}
                  title={className.displayName || qualifiedName}
                  onLinkClick={closePanel}
                />
              </JavaClassTitleMarker>
            </JavaClassTitleRow>
            {resolvedPackageName && (
              <PackageChip label={resolvedPackageName} title={resolvedPackageName} data-testid="JavaClassPackageChip" />
            )}
            {methodMatch && <SearchResultMetaLine value={methodMatch} searchText={searchText} />}
          </JavaClassResultRow>
        )
      })}
      {hasNextPage && (
        <SearchResultListSentinel ref={ref}>
          <LoadingIndicator />
        </SearchResultListSentinel>
      )}
    </SearchResultListRoot>
  )
}

JavaClassSearchList.displayName = 'JavaClassSearchList'

const JavaClassResultRow = styled(SearchResultRowRoot)(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  rowGap: theme.spacing(0.5),
}))

const JavaClassTitleRow = styled(SearchResultRowSection)({
  columnGap: 0,
})

const JavaClassTitleMarker = styled(Marker)({
  display: 'grid',
  minWidth: 0,
})

const PackageChip = styled(JavaPackageChip)({
  justifySelf: 'start',
  maxWidth: '100%',
})
