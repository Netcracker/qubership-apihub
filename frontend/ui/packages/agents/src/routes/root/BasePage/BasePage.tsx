import type { FC } from 'react'
import { useMemo } from 'react'
import { memo } from 'react'
import { Outlet } from 'react-router'
import { Box, styled } from '@mui/material'
import { UserPanel } from './UserPanel'
import { ErrorNotificationHandler, SuccessNotificationHandler, WarningNotificationHandler } from './NotificationHandler'
import { LogoIcon } from '@netcracker/qubership-apihub-ui-shared/icons/LogoIcon'
import { AppHeader } from '@netcracker/qubership-apihub-ui-shared/components/AppHeader'
import { MaintenanceNotification } from '@netcracker/qubership-apihub-ui-shared/components/MaintenanceNotification'
import { SystemInfoPopup, useSystemInfo } from '@netcracker/qubership-apihub-ui-shared/features/system-info'
import { useImageVersion, useVersionInfo } from '@netcracker/qubership-apihub-ui-shared/hooks/frontend-version/useVersionInfo'
import { agent } from '@netcracker/qubership-apihub-ui-shared/utils/version-info'
import {
  ModuleFetchingErrorBoundary,
} from '@netcracker/qubership-apihub-ui-shared/components/ModuleFetchingErrorBoundary/ModuleFetchingErrorBoundary'
import {
  VsCodeExtensionButton,
} from '@netcracker/qubership-apihub-ui-shared/components/Buttons/VsCodeExtensionButton/VsCodeExtensionButton'
import {
  AppHeaderDivider,
} from '@netcracker/qubership-apihub-ui-shared/components/Dividers/AppHeaderDivider/AppHeaderDivider'
import { useAgentEnabled } from '@netcracker/qubership-apihub-ui-shared/features/system-extensions/useSystemExtensions'
import { DEFAULT_PAGE_LAYOUT_GAP } from '@netcracker/qubership-apihub-ui-shared/utils/page-layouts'

// Every page fits this width: the selectors above a page need 915px, and the toolbar of "Promote Version" needs up
// to 947px when its counters show three digits
const PAGE_MIN_WIDTH = 960

export const BasePage: FC = memo(() => {
  const { notification: systemNotification } = useSystemInfo()
  const { frontendVersion, apiProcessorVersion } = useVersionInfo(agent, __APP_VERSION__)
  const imageVersion = useImageVersion(agent)
  const agentEnabled = useAgentEnabled()

  const links = useMemo(
    () => (agentEnabled
      ? [
        { name: 'Portal', pathname: '/portal', 'data-testid': 'PortalHeaderButton' },
        { name: 'Agent', pathname: '/agents', active: true, 'data-testid': 'AgentHeaderButton' },
      ]
      : [
        { name: 'Portal', pathname: '/portal', active: true, 'data-testid': 'PortalHeaderButton' },
      ]),
    [agentEnabled],
  )

  return (
    <ModuleFetchingErrorBoundary showReloadPopup={__APP_VERSION__ !== frontendVersion}>
      <Box
        display="grid"
        gridTemplateRows="max-content 1fr"
        height="100vh"
      >
        <AppHeader
          logo={<LogoIcon/>}
          title="APIHUB"
          links={links}
          action={
            <>
              <VsCodeExtensionButton/>
              <AppHeaderDivider/>
              <SystemInfoPopup
                frontendVersionKey={frontendVersion}
                apiProcessorVersion={apiProcessorVersion}
                imageVersion={imageVersion}
              />
              <UserPanel/>
            </>
          }
        />
        <PageViewport>
          <PageContent>
            <Outlet/>
          </PageContent>
          <ErrorNotificationHandler/>
          <SuccessNotificationHandler/>
          <WarningNotificationHandler/>
        </PageViewport>
        {systemNotification && <MaintenanceNotification value={systemNotification}/>}
      </Box>
    </ModuleFetchingErrorBoundary>
  )
})

// Fills the rest of the window below the header, and a window narrower than PAGE_MIN_WIDTH scrolls the page sideways
const PageViewport = styled(Box)({
  overflowX: 'auto',
})

// The viewport clips what lies outside it, so the gap under the page card, as in the design, holds the card shadow
const PageContent = styled(Box)({
  boxSizing: 'border-box',
  height: '100%',
  minWidth: PAGE_MIN_WIDTH,
  paddingBottom: DEFAULT_PAGE_LAYOUT_GAP,
})
