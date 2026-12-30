import { useMemo } from 'react'

import { useAppApiProcessorVersion } from '@netcracker/qubership-apihub-ui-shared/hooks/frontend-version/useVersionInfo'
import { useVersionProblemDetails } from '@netcracker/qubership-apihub-ui-shared/hooks/versions/useVersionProblemDetails'
import {
  VERSION_PROBLEM_DIALOG_SURFACE,
  type VersionProblemDetails,
} from '@netcracker/qubership-apihub-ui-shared/hooks/versions/versionProblemDetails'
import type { IsLoading } from '@netcracker/qubership-apihub-ui-shared/utils/aliases'
import { isNotEmpty } from '@netcracker/qubership-apihub-ui-shared/utils/arrays'
import { agent } from '@netcracker/qubership-apihub-ui-shared/utils/version-info'

import type { ServiceKey, VersionKey } from '@agents/entities/keys'
import type { Service } from '@agents/entities/services'
import { NO_PREVIOUS_VERSION_OPTION } from '@agents/entities/snapshots'
import type { BaselineOptions } from '../../../baselineOptions'
import { useServices } from '../../../useServices'
import { getSnapshotBaselineOptions } from './snapshotForm'

type SnapshotBaseline = Readonly<{
  /** The services with API documents. */
  services: ReadonlyArray<Service>
  areServicesLoading: IsLoading
  options: BaselineOptions
  /** The problem of the selected baseline version; a blocking one disables "Create Snapshot". */
  problem: VersionProblemDetails
}>

export function useSnapshotBaseline(
  baseline: VersionKey,
  selectedServiceKeys: ReadonlyArray<ServiceKey>,
): SnapshotBaseline {
  const [{ services: discoveredServices }, areServicesLoading] = useServices()
  const appApiProcessorVersion = useAppApiProcessorVersion(agent)

  const services = useMemo(
    () => discoveredServices.filter(({ specs }) => isNotEmpty(specs)),
    [discoveredServices],
  )
  const options = useMemo<BaselineOptions>(() => {
    const { versionKeys, flagsByVersionKey } = getSnapshotBaselineOptions(
      services,
      selectedServiceKeys,
      appApiProcessorVersion,
    )
    // The field keeps its version while the services load again, and MUI warns about a value it cannot find
    const isSelectedVersionListed = baseline === '' || baseline === NO_PREVIOUS_VERSION_OPTION ||
      versionKeys.includes(baseline)
    return {
      versionKeys: [NO_PREVIOUS_VERSION_OPTION, ...(isSelectedVersionListed ? [] : [baseline]), ...versionKeys],
      flagsByVersionKey: flagsByVersionKey,
    }
  }, [appApiProcessorVersion, baseline, selectedServiceKeys, services])

  const flags = options.flagsByVersionKey.get(baseline)
  const problem = useVersionProblemDetails({
    versionKey: baseline,
    hasErrors: flags?.hasErrors,
    changelogHasErrors: flags?.changelogHasErrors,
    apiProcessorVersion: flags?.apiProcessorVersion,
    surface: VERSION_PROBLEM_DIALOG_SURFACE.PUBLISH_PREVIOUS_VERSION,
    app: agent,
  })

  return {
    services: services,
    areServicesLoading: areServicesLoading,
    options: options,
    problem: problem,
  }
}
