import { Alert, Box, FormControlLabel, styled, Switch } from '@mui/material'
import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import type { DashboardVersionDto } from '@portal/entities/libraryDashboards'
import { type FC, useMemo } from 'react'
import { parsePath, useOutletContext, useParams, useSearchParams } from 'react-router'
import { getCatalogError } from '../catalog/catalogErrors'
import { JavaClassListWithPreview } from '../LibraryPage/LibraryVersionPage/javaapi/JavaClassListWithPreview'
import { toLibraryClassListItems } from '../LibraryPage/LibraryVersionPage/javaapi/libraryClassDocument'
import { useDashboardClasses } from './api/useDashboardClasses'
import { DashboardClassPage } from './DashboardClassPage'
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
  const { data, error, isInitialLoading } = useDashboardClasses(dashboardId, version, usedOnly)
  const classes = useMemo(() => toLibraryClassListItems(getClassInventory(data ?? [])), [data])
  if (isInitialLoading) {
    return <LoadingIndicator />
  }
  if (error) {
    return <Alert severity="error">{getCatalogError(error)}</Alert>
  }
  return (
    <Box height="100%" minHeight={0}>
      <JavaClassListWithPreview
        classes={classes}
        initialSize={620}
        maxPreviewWidth={1400}
        prepareLinkFn={item => parsePath(getDashboardClassPath(dashboardId, version, item.className, usedOnly))}
        renderPreview={name => <DashboardClassPage classId={name} usedOnly={usedOnly} />}
      />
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
