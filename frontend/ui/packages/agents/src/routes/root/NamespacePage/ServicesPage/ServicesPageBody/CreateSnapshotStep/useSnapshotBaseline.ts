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

import type { VersionKey } from '@agents/entities/keys'
import type { Service } from '@agents/entities/services'
import { NO_PREVIOUS_VERSION_OPTION } from '@agents/entities/snapshots'
import { type BaselineOptions, toBaselineOptions } from '../../../baselineOptions'
import { useServices } from '../../../useServices'

export type SnapshotBaseline = Readonly<{
  /** The services with API documents. */
  services: ReadonlyArray<Service>
  areServicesLoading: IsLoading
  options: BaselineOptions
  /** The problem of the selected baseline version; a blocking one disables "Create Snapshot" and "Next". */
  problem: VersionProblemDetails
}>

/** The baseline versions of Create Snapshot, with `baseline` as the selected one. */
export function useSnapshotBaseline(baseline: VersionKey): SnapshotBaseline {
  const [{ services: discoveredServices }, areServicesLoading] = useServices()
  const appApiProcessorVersion = useAppApiProcessorVersion(agent)

  // Create Snapshot lists only the services with API documents
  const services = useMemo(
    () => discoveredServices.filter(({ specs }) => isNotEmpty(specs)),
    [discoveredServices],
  )
  const options = useMemo<BaselineOptions>(() => {
    // Every service counts, since a baseline version with errors blocks the whole snapshot
    const { versionKeys, flagsByVersionKey } = toBaselineOptions(services, undefined, appApiProcessorVersion)
    // The field keeps its version while the services load again, and MUI warns about a value it cannot find
    const isSelectedVersionListed = baseline === '' || baseline === NO_PREVIOUS_VERSION_OPTION ||
      versionKeys.includes(baseline)
    return {
      versionKeys: [NO_PREVIOUS_VERSION_OPTION, ...(isSelectedVersionListed ? [] : [baseline]), ...versionKeys],
      flagsByVersionKey: flagsByVersionKey,
    }
  }, [appApiProcessorVersion, baseline, services])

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
