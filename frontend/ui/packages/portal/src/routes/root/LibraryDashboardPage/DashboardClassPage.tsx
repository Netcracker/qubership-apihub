import { Alert, Box, Link, MenuItem, Popover, styled, TextField, Typography } from '@mui/material'
import { CustomChip } from '@netcracker/qubership-apihub-ui-shared/components/CustomChip'
import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { CONTENT_PLACEHOLDER_AREA, Placeholder } from '@netcracker/qubership-apihub-ui-shared/components/Placeholder'
import { TextWithOverflowTooltip } from '@netcracker/qubership-apihub-ui-shared/components/TextWithOverflowTooltip'
import { TitledValue } from '@portal/components/TitledValue'
import type { DashboardVersionDto } from '@portal/entities/libraryDashboards'
import { type FC, useMemo, useState } from 'react'
import { Link as RouterLink, useOutletContext, useSearchParams } from 'react-router'
import { getCatalogError } from '../catalog/catalogErrors'
import { JavaClassPreviewContent } from '../LibraryPage/LibraryVersionPage/javaapi/JavaClassPreviewContent'
import { getLibraryVersionPath } from '../LibraryPage/LibraryVersionPage/libraryVersion'
import { buildLibraryJavaClassData } from '../LibraryPage/LibraryVersionPage/useLibraryJavaClass'
import { useDashboardClasses } from './api/useDashboardClasses'
import { isMissingDashboardContent } from './dashboardErrors'
import { getDashboardClassPath, getDashboardPath } from './dashboardPaths'
import { getSourceKey } from './dashboardSources'

export const DashboardClassPage: FC<{ classId: string; usedOnly: boolean }> = ({ classId, usedOnly }) => {
  const { dashboardId, version } = useOutletContext<DashboardVersionDto>()
  const [params, setParams] = useSearchParams()
  const { data: sources = [], isInitialLoading, error } = useDashboardClasses(dashboardId, version, usedOnly, classId)
  const selected = sources.find(source => getSourceKey(source) === params.get('source')) ?? sources[0]
  const data = useMemo(() => buildLibraryJavaClassData('report', classId, selected, undefined), [classId, selected])
  if (isInitialLoading) {
    return <LoadingIndicator />
  }
  if (error && !isMissingDashboardContent(error)) {
    return <Alert severity="error">{getCatalogError(error)}</Alert>
  }
  if (!selected) {
    return (
      <Placeholder
        area={CONTENT_PLACEHOLDER_AREA}
        invisible={false}
        message={usedOnly ? 'Clear “Used classes only” to search all classes.' : 'Class unavailable in this revision.'}
      />
    )
  }
  return (
    <Preview>
      <SourceBar>
        {sources.length > 1 && (
          <SourceSelector
            size="small"
            select
            label="Source"
            value={getSourceKey(selected)}
            onChange={event => {
              const next = new URLSearchParams(params)
              next.set('source', event.target.value)
              setParams(next)
            }}
          >
            {sources.map(source => (
              <MenuItem key={getSourceKey(source)} value={getSourceKey(source)}>
                {source.libraryId} {source.version} · {source.dashboardId} {source.dashboardVersion}
              </MenuItem>
            ))}
          </SourceSelector>
        )}
        <TitledValue
          title="Library"
          value={
            <TextWithOverflowTooltip typographyComponent="span" tooltipText={selected.libraryId}>
              {selected.version
                ? (
                  <Link component={RouterLink} to={getLibraryVersionPath(selected.libraryId, selected.version)}>
                    {selected.libraryId} {selected.version}
                  </Link>
                )
                : selected.libraryId}
            </TextWithOverflowTooltip>
          }
        />
        <TitledValue
          title="Dashboard"
          value={
            <TextWithOverflowTooltip typographyComponent="span" tooltipText={selected.dashboardId}>
              <Link component={RouterLink} to={getDashboardPath(selected.dashboardId, selected.dashboardVersion)}>
                {selected.dashboardId} {selected.dashboardVersion}
              </Link>
            </TextWithOverflowTooltip>
          }
        />
        <SourceDetails title="Paths" values={selected.paths?.map(path => path.join(' → ')) ?? []} />
        <SourceDetails title="Used by" values={selected.usedBy ?? []} />
      </SourceBar>
      <PreviewContent>
        <JavaClassPreviewContent
          data={data}
          error={null}
          isLoading={false}
          className={classId}
          javaClass={data?.javaClass}
          maxWidthHeaderToolbar={620}
          navigationLinkBuilder={(name: string) => getDashboardClassPath(dashboardId, version, name, usedOnly)}
        />
      </PreviewContent>
    </Preview>
  )
}
DashboardClassPage.displayName = 'DashboardClassPage'
const SourceDetails: FC<{ title: string; values: readonly string[] }> = ({ title, values }) => {
  const [anchor, setAnchor] = useState<HTMLElement>()
  return (
    <>
      <CustomChip
        value={`${title}: ${values.length}`}
        disabled={!values.length}
        onClick={event => setAnchor(event.currentTarget)}
        aria-expanded={!!anchor}
      />
      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={() => setAnchor(undefined)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
      >
        <Values>{values.map(value => <Typography key={value} variant="body2">{value}</Typography>)}</Values>
      </Popover>
    </>
  )
}
SourceDetails.displayName = 'SourceDetails'
const Values = styled(Box)(({ theme }) => ({ padding: theme.spacing(2), maxHeight: '40vh', overflow: 'auto' }))
const Preview = styled(Box)({ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 })
const PreviewContent = styled(Box)({
  flex: 1,
  height: '100%',
  minHeight: 0,
  minWidth: 0,
  display: 'flex',
  flexDirection: 'column',
})
const SourceSelector = styled(TextField)(({ theme }) => ({
  flex: '1 1 auto',
  minWidth: theme.spacing(18),
  maxWidth: '100%',
}))
const SourceBar = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  flexShrink: 0,
  flexWrap: 'wrap',
  gap: theme.spacing(1.5),
  padding: theme.spacing(1, 2),
  borderBottom: `1px solid ${theme.palette.divider}`,
  '& > div': { minWidth: 0, maxWidth: '100%' },
}))
