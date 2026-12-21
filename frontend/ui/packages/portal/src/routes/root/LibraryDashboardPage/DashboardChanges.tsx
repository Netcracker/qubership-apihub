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
  Tooltip,
} from '@mui/material'
import { Changes } from '@netcracker/qubership-apihub-ui-shared/components/Changes'
import { ChangeSeverityFilters } from '@netcracker/qubership-apihub-ui-shared/components/ChangeSeverityFilters'
import { CustomChip } from '@netcracker/qubership-apihub-ui-shared/components/CustomChip'
import { ExpandableItem } from '@netcracker/qubership-apihub-ui-shared/components/ExpandableItem'
import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { RichFiltersLayout } from '@netcracker/qubership-apihub-ui-shared/components/PageLayouts/RichFiltersLayout'
import { CONTENT_PLACEHOLDER_AREA, Placeholder } from '@netcracker/qubership-apihub-ui-shared/components/Placeholder'
import { TextWithOverflowTooltip } from '@netcracker/qubership-apihub-ui-shared/components/TextWithOverflowTooltip'
import { PageTitle } from '@netcracker/qubership-apihub-ui-shared/components/Titles/PageTitle'
import type { ChangeSeverity } from '@netcracker/qubership-apihub-ui-shared/entities/change-severities'
import type { DashboardChangedClass, DashboardVersionDto } from '@portal/entities/libraryDashboards'
import { type FC, useState } from 'react'
import { Link as RouterLink, useOutletContext, useParams } from 'react-router'
import { getCatalogError } from '../catalog/catalogErrors'
import { JAVA_CHANGE_SEVERITIES } from '../LibraryPage/LibraryVersionPage/javaapi/javaApi'
import { useDashboardChanges, useDashboardSummary } from './api/useDashboardChanges'
import { DashboardClassChanges } from './DashboardClassChanges'
import { getClassChangesPath, getDashboardPath } from './dashboardPaths'
import { DashboardReferenceChanges } from './DashboardReferenceChanges'
import { getSourceKey, matchesDashboardChange } from './dashboardSources'

export const DashboardChanges: FC<{ references?: boolean }> = ({ references = false }) => {
  const { classId } = useParams()
  const { dashboardId, version } = useOutletContext<DashboardVersionDto>()
  const { data, error, isInitialLoading } = useDashboardSummary(dashboardId, version)
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState<ChangeSeverity[]>([])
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
          <ToggleButtonGroup
            size="small"
            exclusive
            value={references ? 'references' : 'classes'}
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
          </ToggleButtonGroup>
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

const ChangedClasses: FC<{ search: string; filters: ChangeSeverity[] }> = ({ search, filters }) => {
  const { dashboardId, version } = useOutletContext<DashboardVersionDto>()
  const { data, error, isInitialLoading } = useDashboardChanges(dashboardId, version, 'classes')
  if (isInitialLoading) {
    return <LoadingIndicator />
  }
  if (error) {
    return <Alert severity="error">{getCatalogError(error, 'comparison')}</Alert>
  }
  const rows = data?.filter(row => matchesDashboardChange(row, search, filters))
  if (!rows?.length) {
    return (
      <Placeholder
        area={CONTENT_PLACEHOLDER_AREA}
        invisible={false}
        message={data ? 'No changed classes.' : 'No comparison for this revision.'}
      />
    )
  }
  return (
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
        </TableBody>
      </Table>
    </TableContainer>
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
            <ClassName>
              <CustomChip value={row.kind} isExtraSmall />
              <Link component={RouterLink} to={getClassChangesPath(dashboardId, version, row.classId)}>
                {row.classId}
              </Link>
            </ClassName>
          </ExpandableItem>
        </TableCell>
        <TableCell>{row.libraryId} · {row.dashboardId}</TableCell>
        <TableCell>
          <Changes value={row.changeCounts} mode="compact" />
        </TableCell>
        <TableCell>
          <Tooltip title={row.usedBy?.join(', ') ?? ''}>
            <span>
              <CustomChip value={String(row.usedBy?.length ?? 0)} />
            </span>
          </Tooltip>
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
  gridTemplateRows: 'auto minmax(0,1fr)',
  gap: theme.spacing(2),
  justifyItems: 'start',
  overflow: 'auto',
}))
const ClassName = styled(Box)(({ theme }) => ({ display: 'flex', alignItems: 'center', gap: theme.spacing(1) }))
