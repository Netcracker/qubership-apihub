import type { FC } from 'react'
import { Outlet } from 'react-router'

import { ErrorPage } from '@netcracker/qubership-apihub-ui-shared/components/ErrorPage'
import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { useLibrariesBackendEnabled } from '@netcracker/qubership-apihub-ui-shared/features/system-extensions/useSystemExtensions'
import { useSystemConfiguration } from '@netcracker/qubership-apihub-ui-shared/hooks/authorization/useSystemConfiguration'

export const LibrariesBackendGuard: FC = () => {
  const [configuration] = useSystemConfiguration()
  const enabled = useLibrariesBackendEnabled()
  if (!configuration) {
    return <LoadingIndicator />
  }
  if (!enabled) {
    return <ErrorPage title="Library support is not enabled" homePath="/portal" />
  }
  return <Outlet />
}
LibrariesBackendGuard.displayName = 'LibrariesBackendGuard'
