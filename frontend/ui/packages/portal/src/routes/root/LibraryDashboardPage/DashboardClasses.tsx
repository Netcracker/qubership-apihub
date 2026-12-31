import { Box, FormControlLabel, styled, Switch } from '@mui/material'
import type { ResizeCallback } from 're-resizable'
import { type FC, useCallback, useMemo, useRef, useState } from 'react'
import { parsePath, useOutletContext, useParams, useSearchParams } from 'react-router'

import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { useDocumentTitle } from '@netcracker/qubership-apihub-ui-shared/hooks/common/useDocumentTitle'
import { useResizeObserver } from '@netcracker/qubership-apihub-ui-shared/hooks/common/useResizeObserver'
import { NAVIGATION_MAX_WIDTH, NAVIGATION_MIN_WIDTH } from '@netcracker/qubership-apihub-ui-shared/utils/page-layouts'

import type { DashboardVersionDto } from '@portal/entities/libraryDashboards'
import { usePortalPageSettingsContext } from '@portal/routes/PortalPageSettingsProvider'
import { LibraryErrorAlert } from '@portal/routes/root/LibraryPage/LibraryErrorAlert'

import { getCatalogError } from '../catalog/catalogErrors'
import { JavaClassListWithPreview } from '../LibraryPage/LibraryVersionPage/javaapi/JavaClassListWithPreview'
import { toLibraryClassListItems } from '../LibraryPage/LibraryVersionPage/javaapi/libraryClassDocument'
import type { LibraryClassListItem } from '../LibraryPage/LibraryVersionPage/javaapi/libraryClassListItem'
import { useDashboard } from './api/useDashboard'
import { useDashboardClassPages } from './api/useDashboardClasses'
import { DashboardClassPage, DashboardClassPreview } from './DashboardClassPage'
import { getDashboardClassPath } from './dashboardPaths'
import { getClassInventory } from './dashboardSources'

export const DashboardClasses: FC = () => {
  const { classId } = useParams()
  const [params, setParams] = useSearchParams()
  const usedOnly = params.get('usedOnly') !== 'false'
  return (
    <InventoryLayout>
      <FilterBar>
        <FormControlLabel
          sx={{ m: 0, gap: 1 }}
          label="Used classes only"
          control={
            <Switch
              size="small"
              checked={usedOnly}
              onChange={(_, checked) => {
                const next = new URLSearchParams(params)
                next.set('usedOnly', String(checked))
                next.delete('source')
                if (checked) {
                  next.delete('javaClass')
                }
                setParams(next)
              }}
            />
          }
        />
      </FilterBar>
      {classId ? <DashboardClassPage classId={classId} usedOnly={usedOnly} /> : <Inventory usedOnly={usedOnly} />}
    </InventoryLayout>
  )
}
DashboardClasses.displayName = 'DashboardClasses'

const Inventory: FC<{ usedOnly: boolean }> = ({ usedOnly }) => {
  const { dashboardId, version } = useOutletContext<DashboardVersionDto>()
  const [params] = useSearchParams()
  const source = params.get('source')
  const { data: dashboard } = useDashboard(dashboardId)
  useDocumentTitle(['Classes', version, dashboard?.name ?? dashboardId])
  const { data, error, isLoading, isFetching, retry, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useDashboardClassPages(dashboardId, version, usedOnly)
  const { previewSize, togglePreviewSize } = usePortalPageSettingsContext()
  const bodyRef = useRef<HTMLDivElement>(null)
  const [bodyWidth, setBodyWidth] = useState<number>()
  useResizeObserver(bodyRef, setBodyWidth, !isLoading && (!error || !!data?.length))
  const maxPreviewWidth = bodyWidth === undefined
    ? NAVIGATION_MAX_WIDTH
    : Math.max(0, bodyWidth - NAVIGATION_MIN_WIDTH)
  const handleResize: ResizeCallback = useCallback(
    (_, __, element) => togglePreviewSize(element.offsetWidth),
    [togglePreviewSize],
  )
  const prepareLinkFn = useCallback(
    (item: LibraryClassListItem) =>
      parsePath(getDashboardClassPath(dashboardId, version, item.className, usedOnly, source)),
    [dashboardId, version, usedOnly, source],
  )
  const renderPreview = useCallback(
    (name: string) => <DashboardClassPreview classId={name} usedOnly={usedOnly} maxWidthHeaderToolbar={previewSize} />,
    [usedOnly, previewSize],
  )
  const classes = useMemo(() => toLibraryClassListItems(getClassInventory(data ?? [])), [data])
  if (isLoading) {
    return <LoadingIndicator />
  }
  return (
    <Box height="100%" minHeight={0} display="flex" flexDirection="column">
      {error && (
        <LibraryErrorAlert message={getCatalogError(error, 'class')} onRetry={retry} retryDisabled={isFetching} />
      )}
      {(!error || !!classes.length) && (
        <Box ref={bodyRef} flex={1} minHeight={0}>
          <JavaClassListWithPreview
            classes={classes}
            initialSize={previewSize}
            handleResize={handleResize}
            maxPreviewWidth={maxPreviewWidth}
            prepareLinkFn={prepareLinkFn}
            renderPreview={renderPreview}
            fetchNextPage={fetchNextPage}
            hasNextPage={!error && hasNextPage}
            isNextPageFetching={isFetchingNextPage}
          />
        </Box>
      )}
    </Box>
  )
}
Inventory.displayName = 'Inventory'
const InventoryLayout = styled(Box)({
  display: 'grid',
  gridTemplateRows: 'auto minmax(0,1fr)',
  height: '100%',
  minWidth: 0,
  minHeight: 0,
})
const FilterBar = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  padding: theme.spacing(1, 3),
  borderBottom: `1px solid ${theme.palette.divider}`,
}))
