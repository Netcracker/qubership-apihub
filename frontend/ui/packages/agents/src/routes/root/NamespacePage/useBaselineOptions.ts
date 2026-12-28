import { useMemo } from 'react'

import { useAppApiProcessorVersion } from '@netcracker/qubership-apihub-ui-shared/hooks/frontend-version/useVersionInfo'
import { agent } from '@netcracker/qubership-apihub-ui-shared/utils/version-info'

import { type BaselineOptions, toBaselineOptions } from './baselineOptions'
import { useServices } from './useServices'

export function useBaselineOptions(): BaselineOptions {
  const [{ services }] = useServices()
  const appApiProcessorVersion = useAppApiProcessorVersion(agent)

  return useMemo(
    () => toBaselineOptions(services, appApiProcessorVersion),
    [appApiProcessorVersion, services],
  )
}
