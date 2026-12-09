import type { FC } from 'react'
import { useMemo } from 'react'
import { memo, useCallback } from 'react'
import { Outlet } from 'react-router'
import { Box } from '@mui/material'
import { UserPanel } from './UserPanel'
import type { Theme } from '@mui/material/styles'
import type { SystemStyleObject } from '@mui/system/styleFunctionSx/styleFunctionSx'
import { ErrorNotificationHandler, SuccessNotificationHandler, WarningNotificationHandler } from './NotificationHandler'
import { cutViewPortStyleCalculator } from '@netcracker/qubership-apihub-ui-shared/utils/themes'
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

export const BasePage: FC = memo(() => {
  const { notification: systemNotification } = useSystemInfo()
  const { frontendVersion, apiProcessorVersion } = useVersionInfo(agent, __APP_VERSION__)
  const imageVersion = useImageVersion(agent)
  const agentEnabled = useAgentEnabled()
  const viewPortStyleCalculator = useCallback(
    (theme: Theme): SystemStyleObject<Theme> => {
      return cutViewPortStyleCalculator(theme, 0)
    },
    [],
  )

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
        <Box sx={viewPortStyleCalculator}>
          <Outlet/>
          <ErrorNotificationHandler/>
          <SuccessNotificationHandler/>
          <WarningNotificationHandler/>
        </Box>
        {systemNotification && <MaintenanceNotification value={systemNotification}/>}
      </Box>
    </ModuleFetchingErrorBoundary>
  )
})
