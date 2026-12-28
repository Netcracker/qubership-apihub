import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import { Alert, Box, Link, type LinkProps, MenuItem, Popover, styled, TextField, Typography } from '@mui/material'
import { type FC, useCallback, useId, useMemo, useState } from 'react'
import { Link as RouterLink, useOutletContext, useSearchParams } from 'react-router'

import { CustomChip } from '@netcracker/qubership-apihub-ui-shared/components/CustomChip'
import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { CONTENT_PLACEHOLDER_AREA, Placeholder } from '@netcracker/qubership-apihub-ui-shared/components/Placeholder'
import { TextWithOverflowTooltip } from '@netcracker/qubership-apihub-ui-shared/components/TextWithOverflowTooltip'
import { useDocumentTitle } from '@netcracker/qubership-apihub-ui-shared/hooks/common/useDocumentTitle'

import { TitledValue } from '@portal/components/TitledValue'
import type { DashboardVersionDto } from '@portal/entities/libraryDashboards'

import { getCatalogError } from '../catalog/catalogErrors'
import { JavaClassPreviewContent } from '../LibraryPage/LibraryVersionPage/javaapi/JavaClassPreviewContent'
import { getLibraryVersionPath } from '../LibraryPage/LibraryVersionPage/libraryVersion'
import { buildLibraryJavaClassData } from '../LibraryPage/LibraryVersionPage/useLibraryJavaClass'
import { useDashboard } from './api/useDashboard'
import { useDashboardClassDetails } from './api/useDashboardClasses'
import { isMissingDashboardContent } from './dashboardErrors'
import { getDashboardClassPath, getDashboardPath } from './dashboardPaths'
import { getSourceKey } from './dashboardSources'

type DashboardClassPreviewProps = { classId: string; usedOnly: boolean; maxWidthHeaderToolbar?: number }
type DashboardClassPageProps = DashboardClassPreviewProps & { standalone?: boolean }
type SourceCountPopoverProps = { title: string; values: readonly string[]; countOnly?: boolean }

export const DashboardClassPage: FC<DashboardClassPageProps> = (
  { classId, usedOnly, maxWidthHeaderToolbar, standalone = false },
) => {
  const { dashboardId, version } = useOutletContext<DashboardVersionDto>()
  const { data: dashboard } = useDashboard(dashboardId)
  useDocumentTitle([classId, version, dashboard?.name ?? dashboardId])
  const preview = (
    <DashboardClassPreview
      classId={classId}
      usedOnly={usedOnly}
      maxWidthHeaderToolbar={standalone ? undefined : maxWidthHeaderToolbar}
    />
  )
  if (!standalone) {
    return preview
  }
  return (
    <StandaloneClassLayout>
      <BackLink to={{ pathname: getDashboardPath(dashboardId, version, 'classes'), search: `?usedOnly=${usedOnly}` }}>
        <ArrowBackIcon fontSize="small" />
        Back to classes
      </BackLink>
      {preview}
    </StandaloneClassLayout>
  )
}
DashboardClassPage.displayName = 'DashboardClassPage'

export const DashboardClassPreview: FC<DashboardClassPreviewProps> = ({ classId, usedOnly, maxWidthHeaderToolbar }) => {
  const { dashboardId, version } = useOutletContext<DashboardVersionDto>()
  const [params, setParams] = useSearchParams()
  const { data: sources = [], isInitialLoading, error } = useDashboardClassDetails(
    dashboardId,
    version,
    usedOnly,
    classId,
  )
  const selected = sources.find(source => getSourceKey(source) === params.get('source')) ?? sources[0]
  const data = useMemo(() => buildLibraryJavaClassData('report', classId, selected, undefined), [classId, selected])
  const navigationLinkBuilder = useCallback(
    (name: string) => getDashboardClassPath(dashboardId, version, name, usedOnly),
    [dashboardId, version, usedOnly],
  )
  if (isInitialLoading) {
    return <LoadingIndicator />
  }
  if (error && !isMissingDashboardContent(error)) {
    return <Alert severity="error">{getCatalogError(error, 'class')}</Alert>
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
            <TextWithOverflowTooltip
              typographyComponent="span"
              tooltipText={[selected.libraryId, selected.version].filter(Boolean).join(' ')}
            >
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
            <TextWithOverflowTooltip
              typographyComponent="span"
              tooltipText={[selected.dashboardId, selected.dashboardVersion].filter(Boolean).join(' ')}
            >
              <Link component={RouterLink} to={getDashboardPath(selected.dashboardId, selected.dashboardVersion)}>
                {selected.dashboardId} {selected.dashboardVersion}
              </Link>
            </TextWithOverflowTooltip>
          }
        />
        <SourceCountPopover title="Paths" values={selected.paths?.map(path => path.join(' → ')) ?? []} />
        <SourceCountPopover title="Used by" values={selected.usedBy ?? []} />
      </SourceBar>
      <PreviewContent>
        <JavaClassPreviewContent
          data={data}
          error={null}
          isLoading={false}
          className={classId}
          javaClass={undefined}
          maxWidthHeaderToolbar={maxWidthHeaderToolbar}
          navigationLinkBuilder={navigationLinkBuilder}
        />
      </PreviewContent>
    </Preview>
  )
}
DashboardClassPreview.displayName = 'DashboardClassPreview'

export const SourceCountPopover: FC<SourceCountPopoverProps> = ({ title, values, countOnly = false }) => {
  const id = useId()
  const [anchor, setAnchor] = useState<HTMLElement>()
  const label = `${title}: ${values.length}`
  return (
    <>
      <CustomChip
        component="button"
        value={countOnly ? String(values.length) : label}
        disabled={!values.length}
        onClick={event => setAnchor(event.currentTarget)}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={!!anchor}
        aria-controls={anchor ? id : undefined}
      />
      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={() => setAnchor(undefined)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        PaperProps={{ id: id, role: 'dialog', 'aria-label': title }}
      >
        <Values>
          {values.map((value, index) => <Typography key={`${value}-${index}`} variant="body2">{value}</Typography>)}
        </Values>
      </Popover>
    </>
  )
}
SourceCountPopover.displayName = 'SourceCountPopover'

const StandaloneClassLayout = styled(Box)({
  display: 'grid',
  gridTemplateRows: 'auto minmax(0,1fr)',
  height: '100%',
  minHeight: 0,
})
const BackLink = styled((props: LinkProps<typeof RouterLink>) => <Link {...props} component={RouterLink} />)((
  { theme },
) => ({
  display: 'inline-flex',
  alignItems: 'center',
  justifySelf: 'start',
  gap: theme.spacing(1),
  margin: theme.spacing(1, 2),
}))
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
