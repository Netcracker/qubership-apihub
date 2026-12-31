import { Alert, Box, Button, Stack, styled, TextField, Typography } from '@mui/material'
import { type FC, useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'

import { BodyCard } from '@netcracker/qubership-apihub-ui-shared/components/BodyCard'
import { ButtonWithHint } from '@netcracker/qubership-apihub-ui-shared/components/Buttons/ButtonWithHint'
import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { NavigationMenu, type SidebarMenu } from '@netcracker/qubership-apihub-ui-shared/components/NavigationMenu'
import { PageLayout } from '@netcracker/qubership-apihub-ui-shared/components/PageLayout'
import { UploadButton } from '@netcracker/qubership-apihub-ui-shared/components/UploadButton'
import { useDocumentTitle } from '@netcracker/qubership-apihub-ui-shared/hooks/common/useDocumentTitle'
import {
  useExpandNavigationMenuSearchParam,
} from '@netcracker/qubership-apihub-ui-shared/hooks/searchparams/useExpandNavigationMenuSearchParam'
import { ConfigureIcon } from '@netcracker/qubership-apihub-ui-shared/icons/ConfigureIcon'

import type { DashboardDto, DashboardReferenceTree, DashboardVersionDto } from '@portal/entities/libraryDashboards'
import { CONFIGURATION_PAGE } from '@portal/routes'
import { useShowSuccessNotification } from '@portal/routes/root/BasePage/Notification'

import { getCatalogError } from '../catalog/catalogErrors'
import { getManageableVersionStatuses } from '../LibraryPage/libraryPermissions'
import { useDashboard } from './api/useDashboard'
import { useDashboardContent } from './api/useDashboardContent'
import { useDashboardVersion } from './api/useDashboardVersions'
import { DashboardSidebar } from './DashboardNavigation'
import { getConfigurePath, getDashboardPath, parseDashboardVersion } from './dashboardPaths'
import { DashboardReferenceEditor } from './DashboardReferenceEditor'
import { DashboardReferenceList } from './DashboardReferences'
import { DashboardToolbar } from './DashboardToolbar'
import { PublishDashboardDialog } from './PublishDashboardDialog'
import { useDashboardPublicationStatus } from './useDashboardPublicationStatus'

const CONFIGURE_MENU_ITEMS: SidebarMenu[] = [
  {
    id: CONFIGURATION_PAGE,
    title: 'Configuration',
    tooltip: 'Configuration',
    icon: <ConfigureIcon />,
    'data-testid': 'ConfigureVersionButton',
  },
]

type PublicationFormProps = {
  dashboard?: DashboardDto
  source?: DashboardVersionDto
  direct: DashboardReferenceTree[]
  initialJdeps: string
}

export const ConfigureDashboardPage: FC = () => {
  const { dashboardId = '' } = useParams()
  const [params] = useSearchParams()
  const from = params.get('from') ?? ''
  const { data: dashboard } = useDashboard(dashboardId)
  useDocumentTitle(['Configuration', from, dashboard?.name ?? dashboardId])
  const pin = parseDashboardVersion(from)?.revision ? from : ''
  const version = useDashboardVersion(dashboardId, pin)
  const tree = useDashboardContent(dashboardId, pin, 'references')
  const report = useDashboardContent(dashboardId, pin, 'jdeps')
  if (from && !pin) {
    return <Alert severity="error">Select an exact source revision.</Alert>
  }
  const error = version.error ?? tree.error ?? report.error
  const hasSourceData = !pin || (version.data !== undefined && tree.data !== undefined && report.data !== undefined)
  if (error && !hasSourceData) {
    return <Alert severity="error">{getCatalogError(error)}</Alert>
  }
  if (version.isInitialLoading || tree.isInitialLoading || report.isInitialLoading) {
    return <LoadingIndicator />
  }
  const direct = tree.data?.references ?? []
  return (
    <PublicationForm
      key={pin}
      dashboard={dashboard}
      source={version.data}
      direct={direct}
      initialJdeps={report.data?.jdeps ?? ''}
    />
  )
}
ConfigureDashboardPage.displayName = 'ConfigureDashboardPage'

const PublicationForm: FC<PublicationFormProps> = ({ dashboard, source, direct, initialJdeps }) => {
  const { dashboardId: id = '' } = useParams()
  const navigate = useNavigate()
  const showSuccessNotification = useShowSuccessNotification()
  const [params, setParams] = useSearchParams()
  const buildId = params.get('buildId') || undefined

  const [jdeps, setJdeps] = useState(initialJdeps)
  const [references, setReferences] = useState<DashboardReferenceTree[]>(direct)
  const [adding, setAdding] = useState(false)
  const [open, setOpen] = useState(false)
  const [fileError, setFileError] = useState('')
  const [filename, setFilename] = useState('')
  const [reading, setReading] = useState(false)
  const [expand, setExpand] = useExpandNavigationMenuSearchParam()
  const result = useDashboardPublicationStatus(id, buildId)
  const publishedPin = result.pin
  useEffect(() => {
    if (publishedPin) {
      showSuccessNotification({ message: 'Dashboard revision has been published' })
      navigate(getDashboardPath(id, publishedPin), { replace: true })
    }
  }, [id, navigate, publishedPin, showSuccessNotification])
  if (publishedPin) {
    return null
  }
  if (!dashboard || !getManageableVersionStatuses(dashboard).length) {
    return <Alert severity="warning">You do not have permission to publish versions.</Alert>
  }
  const section = params.get('section') === 'jdeps' ? 'jdeps' : 'references'
  const items = [{ id: 'references', title: 'References' }, { id: 'jdeps', title: 'jdeps' }].map(item => {
    const query = new URLSearchParams(params)
    query.set('section', item.id)
    return { ...item, url: `${getConfigurePath(id)}?${query}` }
  })
  const disabled = !!buildId
  const action = (
    <ButtonWithHint
      variant="contained"
      disabled={disabled || reading}
      disableHint={!disabled && !reading}
      hint={reading ? 'Reading jdeps report' : 'Publishing dashboard'}
      onClick={() => setOpen(true)}
      title="Publish"
      data-testid="PublishButton"
    />
  )
  return (
    <PageLayout
      toolbar={
        <DashboardToolbar
          dashboard={dashboard}
          title={`${dashboard.name}: ${source ? 'Edit' : 'Create New'} Version`}
          version={source}
          action={action}
        />
      }
      menu={
        <NavigationMenu
          open={expand}
          setOpen={setExpand}
          activeItem={CONFIGURATION_PAGE}
          sidebarMenuItems={CONFIGURE_MENU_ITEMS}
          onSelectItem={() => undefined}
        />
      }
      body={
        <PageLayout
          nestedPage
          navigation={<DashboardSidebar title="Configuration" items={items} active={section} />}
          body={
            <BodyCard
              action={section === 'references' && (
                <Button
                  variant="contained"
                  onClick={() => setAdding(true)}
                  disabled={disabled}
                  data-testid="AddReferenceButton"
                >
                  Add Reference
                </Button>
              )}
              header={section === 'references' ? 'Configure Dashboard' : 'jdeps'}
              overrideBodySx={{ overflow: 'auto' }}
              body={
                <Stack spacing={2}>
                  {buildId && (
                    <Alert
                      severity={result.error ? 'error' : 'info'}
                      action={result.error && (
                        <Button
                          onClick={() => {
                            const next = new URLSearchParams(params)
                            next.delete('buildId')
                            setParams(next, { replace: true })
                          }}
                        >
                          Return to draft
                        </Button>
                      )}
                    >
                      {result.error ?? 'Publishing dashboard…'}
                    </Alert>
                  )}

                  {section === 'references'
                    ? (
                      <>
                        <DashboardReferenceList
                          nodes={references}
                          onRemove={disabled
                            ? undefined
                            : node => setReferences(references.filter(item => item !== node))}
                        />
                        {adding && (
                          <DashboardReferenceEditor
                            id={id}
                            parent={dashboard.parentPackageId}
                            references={references}
                            onChange={setReferences}
                            onClose={() => setAdding(false)}
                          />
                        )}
                      </>
                    )
                    : (
                      <>
                        <Typography variant="body2">
                          Paste a jdeps report or upload a text file to identify which Java classes are used.
                        </Typography>
                        <TextField
                          disabled={disabled || reading}
                          multiline
                          minRows={3}
                          maxRows={10}
                          label="Optional jdeps report"
                          value={jdeps}
                          onChange={event => {
                            setJdeps(event.target.value)
                            setFilename('')
                            setFileError('')
                          }}
                        />
                        <ReportActions>
                          <UploadButton
                            title="Upload jdeps report"
                            withIcon
                            variant="outlined"
                            disabled={disabled || reading}
                            onUpload={async event => {
                              const file = event.target.files?.[0]
                              if (file) {
                                setReading(true)
                                setFileError('')
                                try {
                                  setJdeps(await file.text())
                                  setFilename(file.name)
                                } catch {
                                  setFileError('Could not read the jdeps report.')
                                } finally {
                                  setReading(false)
                                }
                              }
                            }}
                          />

                          <Button
                            variant="outlined"
                            disabled={disabled || reading || !(jdeps || filename || fileError)}
                            onClick={() => {
                              setFilename('')
                              setJdeps('')
                              setFileError('')
                            }}
                          >
                            Clear
                          </Button>
                          <Typography variant="body2">
                            {filename || (jdeps ? `${jdeps.split(/\r?\n/).length} lines` : '')}
                          </Typography>
                        </ReportActions>
                        {fileError && <Alert severity="error">{fileError}</Alert>}
                      </>
                    )}
                  {open && (
                    <PublishDashboardDialog
                      dashboard={dashboard}
                      onClose={() => setOpen(false)}
                      source={source}
                      references={references}
                      jdeps={jdeps}
                      onStart={build => {
                        const next = new URLSearchParams(params)
                        setOpen(false)
                        next.set('buildId', build)
                        setParams(next, { replace: true })
                      }}
                    />
                  )}
                </Stack>
              }
            />
          }
        />
      }
    />
  )
}
PublicationForm.displayName = 'PublicationForm'
const ReportActions = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(2),
  flexWrap: 'wrap',
}))
