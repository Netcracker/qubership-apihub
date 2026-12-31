import { Alert, Link } from '@mui/material'
import { type FC, memo, useCallback, useMemo, useState } from 'react'
import { NavLink, useLocation, useSearchParams } from 'react-router'

import { ChangeSeverityFilters } from '@netcracker/qubership-apihub-ui-shared/components/ChangeSeverityFilters'
import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { RichFiltersLayout } from '@netcracker/qubership-apihub-ui-shared/components/PageLayouts/RichFiltersLayout'
import { ListBox } from '@netcracker/qubership-apihub-ui-shared/components/Panels/ListBox'
import { TextWithOverflowTooltip } from '@netcracker/qubership-apihub-ui-shared/components/TextWithOverflowTooltip'
import { PageTitle } from '@netcracker/qubership-apihub-ui-shared/components/Titles/PageTitle'
import type { ChangeSeverity } from '@netcracker/qubership-apihub-ui-shared/entities/change-severities'
import {
  useSeverityFiltersSearchParam,
} from '@netcracker/qubership-apihub-ui-shared/hooks/change-severities/useSeverityFiltersSearchParam'

import type { LibraryVersion } from '@portal/entities/libraries'
import { useSetBackwardLocationContext } from '@portal/routes/BackwardLocationProvider'
import { usePortalPageSettingsContext } from '@portal/routes/PortalPageSettingsProvider'
import {
  getJavaClassPageLink,
  getPreviousLibraryVersion,
  JAVA_CHANGE_SEVERITIES,
  parseJavaSeverityFilters,
  toLibraryClassKinds,
} from './javaapi/javaApi'
import { JavaChangesTable } from './javaapi/JavaChangesTable'
import { JavaTypeFilter, useJavaTypeFilter } from './javaapi/JavaTypeFilter'
import type { LibraryClassListItem } from './javaapi/libraryClassListItem'
import { getLibraryVersionPath } from './libraryVersion'
import { useLibraryChanges, useLibraryChangesSummary } from './useLibraryChanges'

type LibraryChangesTabProps = Readonly<{
  version: LibraryVersion
}>

type LibraryChangesBodyProps = Readonly<
  & Pick<
    ReturnType<typeof useLibraryChanges>,
    'data' | 'isLoading' | 'error' | 'hasNextPage' | 'isFetchingNextPage' | 'fetchNextPage'
  >
  & {
    libraryId: LibraryVersion['libraryId']
    version: LibraryVersion['version']
    previous: ReturnType<typeof getPreviousLibraryVersion>
    summaryError: Error | null
    filtersActive: boolean
    prepareLinkFn: (javaClass: LibraryClassListItem) => { pathname: string; search: string }
    onLinkClick: () => void
  }
>

export const LibraryChangesTab: FC<LibraryChangesTabProps> = memo(({ version }) => {
  const [query] = useSearchParams()
  const previous = useMemo(() => getPreviousLibraryVersion(query), [query])
  const { data: changesSummary, error: summaryError } = useLibraryChangesSummary(
    version.libraryId,
    version.version,
    previous,
  )
  const [searchValue, setSearchValue] = useState('')
  const trimmedSearchValue = searchValue.trim()
  const [javaType] = useJavaTypeFilter()
  const [rawSeverityFilters, setSeverityFilters] = useSeverityFiltersSearchParam()
  const severityFilters = useMemo(() => parseJavaSeverityFilters(rawSeverityFilters), [rawSeverityFilters])
  const handleSeverityFilters = useCallback((selected: ChangeSeverity[]) => {
    setSeverityFilters(selected.toString())
  }, [setSeverityFilters])
  const filtersActive = !!trimmedSearchValue || !!javaType || severityFilters.length > 0
  const { data, isLoading, error, hasNextPage, isFetchingNextPage, fetchNextPage } = useLibraryChanges(
    version.libraryId,
    version.version,
    previous,
    {
      textFilter: trimmedSearchValue || undefined,
      kinds: toLibraryClassKinds(javaType),
      severities: severityFilters.length ? severityFilters : undefined,
    },
  )
  const { hideFiltersPanel, toggleHideFiltersPanel } = usePortalPageSettingsContext()
  const { pathname, search } = useLocation()
  const setBackwardLocation = useSetBackwardLocationContext()
  // the server compares with these defaults when the query names no other version
  const previousLibraryId = previous.previousLibraryId ?? version.libraryId
  const previousVersion = previous.previousVersion ?? version.previousVersion
  const prepareLinkFn = useCallback(
    (javaClass: LibraryClassListItem) =>
      getJavaClassPageLink(version.libraryId, version.version, javaClass.className, 'diff', previous),
    [version.libraryId, version.version, previous],
  )
  const onLinkClick = useCallback((): void => {
    setBackwardLocation(current => ({ ...current, fromOperation: { pathname, search } }))
  }, [pathname, search, setBackwardLocation])

  return (
    <RichFiltersLayout
      title={
        <PageTitle
          title={previousVersion ? 'API changes compared to' : 'API changes'}
          titleComponent={previousVersion && (
            <TextWithOverflowTooltip tooltipText={previousVersion} variant="inherit" sx={{ minWidth: 0 }}>
              <Link
                component={NavLink}
                to={getLibraryVersionPath(previousLibraryId, previousVersion)}
                data-testid="ComparedToLink"
              >
                {previousVersion}
              </Link>
            </TextWithOverflowTooltip>
          )}
        />
      }
      searchPlaceholder="Search Java types"
      setSearchValue={setSearchValue}
      hideFiltersPanel={hideFiltersPanel}
      onClickFilterButton={toggleHideFiltersPanel}
      filtersApplied={!!javaType}
      filters={<JavaTypeFilter />}
      hideViewToggle
      hideExport
      additionalActions={changesSummary && (
        <ChangeSeverityFilters
          changes={changesSummary}
          changeSeverities={JAVA_CHANGE_SEVERITIES}
          filters={severityFilters}
          handleFilters={handleSeverityFilters}
        />
      )}
      body={
        <LibraryChangesBody
          libraryId={version.libraryId}
          version={version.version}
          previous={previous}
          data={data}
          isLoading={isLoading}
          error={error}
          summaryError={summaryError}
          filtersActive={filtersActive}
          prepareLinkFn={prepareLinkFn}
          onLinkClick={onLinkClick}
          fetchNextPage={fetchNextPage}
          hasNextPage={hasNextPage}
          isFetchingNextPage={isFetchingNextPage}
        />
      }
      data-testid="LibraryChangesTab"
    />
  )
})
LibraryChangesTab.displayName = 'LibraryChangesTab'

const LibraryChangesBody: FC<LibraryChangesBodyProps> = ({
  libraryId,
  version,
  previous,
  data,
  isLoading,
  error,
  summaryError,
  filtersActive,
  prepareLinkFn,
  onLinkClick,
  fetchNextPage,
  hasNextPage,
  isFetchingNextPage,
}) => {
  if (isLoading) {
    return <LoadingIndicator />
  }
  if (error || summaryError) {
    return <Alert severity="error">{error?.message ?? summaryError?.message}</Alert>
  }
  if (!data) {
    return <Alert severity="info">No comparison has been computed for this version pair.</Alert>
  }
  return (
    <ListBox>
      <JavaChangesTable
        libraryId={libraryId}
        version={version}
        previous={previous}
        classes={data.classes}
        emptyMessage={filtersActive ? 'No changes match your filters.' : 'No changes'}
        prepareLinkFn={prepareLinkFn}
        onLinkClick={onLinkClick}
        fetchNextPage={fetchNextPage}
        hasNextPage={hasNextPage}
        isNextPageFetching={isFetchingNextPage}
      />
    </ListBox>
  )
}
LibraryChangesBody.displayName = 'LibraryChangesBody'
