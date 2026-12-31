import { Alert, Box, Link, styled, Typography } from '@mui/material'
import type { FC } from 'react'
import { Link as RouterLink, useOutletContext, useParams } from 'react-router'

import { Changes } from '@netcracker/qubership-apihub-ui-shared/components/Changes'
import { CustomChip } from '@netcracker/qubership-apihub-ui-shared/components/CustomChip'
import { FormattedDate } from '@netcracker/qubership-apihub-ui-shared/components/FormattedDate'
import { FrontTruncatedText } from '@netcracker/qubership-apihub-ui-shared/components/FrontTruncatedText'
import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { CONTENT_PLACEHOLDER_AREA, Placeholder } from '@netcracker/qubership-apihub-ui-shared/components/Placeholder'
import { useDocumentTitle } from '@netcracker/qubership-apihub-ui-shared/hooks/common/useDocumentTitle'

import type { DashboardVersionDto } from '@portal/entities/libraryDashboards'

import { getCatalogError } from '../catalog/catalogErrors'
import { getManageableVersionStatuses } from '../LibraryPage/libraryPermissions'
import { ContractsSummary } from '../PortalPage/VersionPage/VersionOverviewSubPage/SummaryTab/ContractsSummary'
import { SummaryPanels } from '../PortalPage/VersionPage/VersionOverviewSubPage/SummaryTab/SummaryPanel'
import { SummarySection } from '../PortalPage/VersionPage/VersionOverviewSubPage/SummaryTab/SummarySection'
import { useDashboard } from './api/useDashboard'
import { useDashboardSummary } from './api/useDashboardChanges'
import { getConfigurePath, getDashboardPath } from './dashboardPaths'

export const DashboardOverview: FC = () => {
  const { dashboardId: id = '' } = useParams()
  const { data: dashboard } = useDashboard(id)
  const version = useOutletContext<DashboardVersionDto | undefined>()
  useDocumentTitle(['Overview', version?.version, dashboard?.name ?? id])
  if (!version) {
    return (
      <Placeholder
        invisible={false}
        area={CONTENT_PLACEHOLDER_AREA}
        message={
          <Box>
            Library Dashboard is empty. {dashboard && !!getManageableVersionStatuses(dashboard).length && (
              <>
                <Link component={RouterLink} to={getConfigurePath(id)}>Create</Link> a new version.
              </>
            )}
          </Box>
        }
      />
    )
  }
  return (
    <Box>
      <Typography variant="subtitle1">Version summary</Typography>
      <VersionMetrics component="dl">
        <Typography component="dt" variant="subtitle2" gridArea="currentTitle">Current Version</Typography>
        <Value component="dd" gridArea="current">
          <FrontTruncatedText text={version.version} />
        </Value>
        <Typography component="dt" variant="subtitle2" gridArea="previousTitle">Previous Version</Typography>
        <Value component="dd" gridArea="previous">
          {version.previousVersion
            ? (
              <FrontTruncatedText text={version.previousVersion}>
                <Link component={RouterLink} to={getDashboardPath(id, version.previousVersion)}>
                  {version.previousVersion}
                </Link>
              </FrontTruncatedText>
            )
            : '—'}
        </Value>
        <Typography component="dt" variant="subtitle2" gridArea="publisherTitle">Published By</Typography>
        <Value component="dd" gridArea="publisher">{version.createdBy}</Value>
        <Typography component="dt" variant="subtitle2" gridArea="dateTitle">Publication Date</Typography>
        <Value component="dd" gridArea="date">
          <FormattedDate value={version.createdAt} />
        </Value>
        <Typography component="dt" variant="subtitle2" gridArea="descriptionTitle">Description</Typography>
        <DescriptionValue component="dd" gridArea="description">{dashboard?.description || '—'}</DescriptionValue>
        <Typography component="dt" variant="subtitle2" gridArea="labelsTitle">Labels</Typography>
        <Value component="dd" gridArea="labels">
          {version.labels?.length ? version.labels.map(label => <CustomChip key={label} value={label} />) : '—'}
        </Value>
      </VersionMetrics>
      <DashboardSummary />
    </Box>
  )
}
DashboardOverview.displayName = 'DashboardOverview'

const DashboardSummary: FC = () => {
  const { dashboardId, version, previousVersion } = useOutletContext<DashboardVersionDto>()
  const { data, error, isInitialLoading } = useDashboardSummary(dashboardId, version, !!previousVersion)
  if (isInitialLoading) {
    return <LoadingIndicator />
  }
  if (error) {
    return <Alert severity="error">{getCatalogError(error, 'comparison')}</Alert>
  }
  return (
    <ContractsSummary>
      <SummarySection>
        <SummaryPanels
          numbers={{
            title: 'JavaAPI Validation',
            metrics: [{
              label: 'Number of changes',
              value: data ? <Changes value={data.changeCounts} mode="compact" zeroView /> : '—',
            }],
          }}
        />
      </SummarySection>
    </ContractsSummary>
  )
}
DashboardSummary.displayName = 'DashboardSummary'

const VersionMetrics = styled(Box)(({ theme }) => ({
  display: 'grid',
  margin: theme.spacing(1, 0, 0),
  rowGap: theme.spacing(1),
  columnGap: theme.spacing(4),
  gridTemplateColumns: `max-content minmax(0,${theme.spacing(25)}) max-content minmax(0,1fr)`,
  gridTemplateAreas: `
    'currentTitle current publisherTitle publisher'
    'previousTitle previous dateTitle date'
    '. . descriptionTitle description'
    '. . labelsTitle labels'
  `,
  alignItems: 'baseline',
  [theme.breakpoints.down('lg')]: {
    gridTemplateColumns: 'max-content minmax(0,1fr)',
    gridTemplateAreas: `
      'currentTitle current'
      'previousTitle previous'
      'publisherTitle publisher'
      'dateTitle date'
      'descriptionTitle description'
      'labelsTitle labels'
    `,
  },
}))

const Value = styled(Box)(({ theme }) => ({
  ...theme.typography.body2,
  margin: 0,
  minWidth: 0,
  overflowWrap: 'anywhere',
  '& .MuiChip-root': { marginRight: theme.spacing(1), maxWidth: '100%' },
}))

const DescriptionValue = styled(Value)({ whiteSpace: 'pre-wrap' })
