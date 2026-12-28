import {
  Alert,
  Box,
  Link,
  styled,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  ToggleButton,
  ToggleButtonGroup,
} from '@mui/material'
import { type FC, useEffect, useRef, useState } from 'react'
import { Link as RouterLink, parsePath, useOutletContext, useParams } from 'react-router'

import { Changes } from '@netcracker/qubership-apihub-ui-shared/components/Changes'
import { ChangeSeverityFilters } from '@netcracker/qubership-apihub-ui-shared/components/ChangeSeverityFilters'
import { ExpandableItem } from '@netcracker/qubership-apihub-ui-shared/components/ExpandableItem'
import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { RichFiltersLayout } from '@netcracker/qubership-apihub-ui-shared/components/PageLayouts/RichFiltersLayout'
import { CONTENT_PLACEHOLDER_AREA, Placeholder } from '@netcracker/qubership-apihub-ui-shared/components/Placeholder'
import { TextWithOverflowTooltip } from '@netcracker/qubership-apihub-ui-shared/components/TextWithOverflowTooltip'
import { PageTitle } from '@netcracker/qubership-apihub-ui-shared/components/Titles/PageTitle'
import type { ChangeSeverity } from '@netcracker/qubership-apihub-ui-shared/entities/change-severities'
import { useDocumentTitle } from '@netcracker/qubership-apihub-ui-shared/hooks/common/useDocumentTitle'
import { useIntersectionObserver } from '@netcracker/qubership-apihub-ui-shared/hooks/common/useIntersectionObserver'

import type { DashboardChangedClass, DashboardVersionDto } from '@portal/entities/libraryDashboards'

import { getCatalogError } from '../catalog/catalogErrors'
import { JAVA_CHANGE_SEVERITIES } from '../LibraryPage/LibraryVersionPage/javaapi/javaApi'
import { JavaClassTitleWithMeta } from '../LibraryPage/LibraryVersionPage/javaapi/JavaClassTitleWithMeta'
import {
  LIBRARY_CLASS_TYPE_KINDS,
  splitLibraryClassName,
} from '../LibraryPage/LibraryVersionPage/javaapi/libraryClassPresentation'
import { useDashboard } from './api/useDashboard'
import { useDashboardChangePages, useDashboardSummary } from './api/useDashboardChanges'
import { DashboardClassChanges } from './DashboardClassChanges'
import { SourceCountPopover } from './DashboardClassPage'
import { getClassChangesPath, getDashboardPath } from './dashboardPaths'
import { DashboardReferenceChanges } from './DashboardReferenceChanges'
import { getSourceKey, matchesDashboardChange, shouldFetchMoreFilteredRows } from './dashboardSources'

export const DashboardChanges: FC<{ references?: boolean }> = ({ references = false }) => {
  const { classId } = useParams()
  const { dashboardId, version } = useOutletContext<DashboardVersionDto>()
  const { data: dashboard } = useDashboard(dashboardId)
  useDocumentTitle([
    classId,
    references ? 'Changes by Reference' : 'API Changes',
    version,
    dashboard?.name ?? dashboardId,
  ])
  const { data, error, isInitialLoading } = useDashboardSummary(dashboardId, version)
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState<ChangeSeverity[]>([])
  useEffect(() => {
    setSearch('')
    setFilters([])
  }, [version])

  if (isInitialLoading) {
    return <LoadingIndicator />
  }
  if (error) {
    return <Alert severity="error">{getCatalogError(error, 'comparison')}</Alert>
  }
  if (!data) {
    return <Placeholder invisible={false} area={CONTENT_PLACEHOLDER_AREA} message="No comparison for this revision." />
  }
  const previous = data.previousVersion
  const activeList = references ? 'references' : 'classes'
  return (
    <RichFiltersLayout
      title={
        <PageTitle
          title="API changes compared to"
          titleComponent={
            <TextWithOverflowTooltip tooltipText={previous} variant="inherit">
              <Link component={RouterLink} to={getDashboardPath(dashboardId, previous)}>{previous}</Link>
            </TextWithOverflowTooltip>
          }
        />
      }
      hideFiltersPanel
      hideFilterButton
      hideExport
      hideViewToggle
      filters={null}
      searchPlaceholder={references ? 'Search references' : 'Search Java types'}
      searchValue={search}
      setSearchValue={setSearch}
      hideSearch={!!classId}
      additionalActions={!classId && (
        <ChangeSeverityFilters
          changes={data.changeCounts}
          filters={filters}
          handleFilters={setFilters}
          changeSeverities={JAVA_CHANGE_SEVERITIES}
        />
      )}
      body={
        <ChangesBody>
          <ChangesToggleGroup
            size="small"
            exclusive
            value={classId ? null : activeList}
            aria-label="View changes"
          >
            <ToggleButton value="classes" component={RouterLink} to={getDashboardPath(dashboardId, version, 'changes')}>
              Changed Classes
            </ToggleButton>
            <ToggleButton
              value="references"
              component={RouterLink}
              to={getDashboardPath(dashboardId, version, 'changes/references')}
            >
              By Reference
            </ToggleButton>
          </ChangesToggleGroup>
          {classId
            ? <DashboardClassChanges classId={classId} />
            : references
            ? <DashboardReferenceChanges search={search} filters={filters} />
            : <ChangedClasses search={search} filters={filters} />}
        </ChangesBody>
      }
    />
  )
}
DashboardChanges.displayName = 'DashboardChanges'

const ChangedClasses: FC<{ search: string; filters: readonly ChangeSeverity[] }> = ({ search, filters }) => {
  const { dashboardId, version } = useOutletContext<DashboardVersionDto>()
  const { data, error, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useDashboardChangePages(
    dashboardId,
    version,
    'classes',
  )
  const rows = data?.filter(row => matchesDashboardChange(row, search, filters)) ?? []
  const filteredCount = rows.length
  const sentinel = useRef<HTMLDivElement>(null)
  const canLoadMore = !error && hasNextPage
  const shouldFetchMore = shouldFetchMoreFilteredRows({
    filteredCount,
    hasNextPage,
    isFetchingNextPage,
    error,
  })
  useIntersectionObserver(sentinel, isFetchingNextPage, canLoadMore && filteredCount > 0, fetchNextPage)
  useEffect(() => {
    if (shouldFetchMore) {
      fetchNextPage()
    }
  }, [shouldFetchMore, fetchNextPage, data?.length])

  if (isLoading || (filteredCount === 0 && canLoadMore)) {
    return <LoadingIndicator />
  }
  if (!error && filteredCount === 0) {
    const emptyMessage = data?.length ? 'No changes match your filters.' : 'No changed classes.'
    return (
      <Placeholder
        area={CONTENT_PLACEHOLDER_AREA}
        invisible={false}
        message={data ? emptyMessage : 'No comparison for this revision.'}
      />
    )
  }
  return (
    <Box display="flex" flexDirection="column" minHeight={0}>
      {error && <Alert severity="error">{getCatalogError(error, 'comparison')}</Alert>}
      {filteredCount > 0 && (
        <TableContainer>
          <Table stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell>Java types</TableCell>
                <TableCell>Source</TableCell>
                <TableCell>Severity</TableCell>
                <TableCell>Used by</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map(row => <ChangedClass key={JSON.stringify([row.classId, getSourceKey(row)])} row={row} />)}
              {canLoadMore && (
                <TableRow>
                  <TableCell colSpan={4}>
                    <Box ref={sentinel}>
                      <LoadingIndicator />
                    </Box>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Box>
  )
}
ChangedClasses.displayName = 'ChangedClasses'

const ChangedClass: FC<{ row: DashboardChangedClass }> = ({ row }) => {
  const { dashboardId, version } = useOutletContext<DashboardVersionDto>()
  const [open, setOpen] = useState(false)
  return (
    <>
      <TableRow hover>
        <TableCell>
          <ExpandableItem expanded={open} showToggler onToggle={setOpen}>
            <JavaClassTitleWithMeta
              javaClass={{
                className: row.classId,
                ...splitLibraryClassName(row.classId),
                typeKind: LIBRARY_CLASS_TYPE_KINDS[row.kind],
              }}
              link={parsePath(getClassChangesPath(dashboardId, version, row.classId))}
            />
          </ExpandableItem>
        </TableCell>
        <TableCell>{row.libraryId} · {row.dashboardId}</TableCell>
        <TableCell>
          <Changes value={row.changeCounts} mode="compact" />
        </TableCell>
        <TableCell>
          <SourceCountPopover title="Used by" values={row.usedBy ?? []} countOnly />
        </TableCell>
      </TableRow>
      {open && (
        <TableRow>
          <TableCell colSpan={4}>
            <DashboardClassChanges classId={row.classId} source={getSourceKey(row)} />
          </TableCell>
        </TableRow>
      )}
    </>
  )
}
ChangedClass.displayName = 'ChangedClass'
const ChangesBody = styled(Box)(({ theme }) => ({
  height: '100%',
  display: 'grid',
  gridTemplateColumns: 'minmax(0,1fr)',
  gridTemplateRows: 'auto minmax(0,1fr)',
  gap: theme.spacing(2),
  overflow: 'auto',
}))
const ChangesToggleGroup = styled(ToggleButtonGroup)({ justifySelf: 'start' })
