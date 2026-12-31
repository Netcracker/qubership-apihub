import { checkVersionRestrictedSymbols } from '@netcracker/qubership-apihub-ui-shared/utils/validations'

import type { ServiceKey, VersionKey } from '@agents/entities/keys'
import type { Service } from '@agents/entities/services'
import { getPreviousVersionOptionLabel, NO_PREVIOUS_VERSION_OPTION } from '@agents/entities/snapshots'
import { type BaselineOptions, toBaselineOptions } from '../../../baselineOptions'

export const SNAPSHOT_VERSION_EQUALS_BASELINE_ERROR = 'Snapshot version must not be the same as Baseline Version'
export const SNAPSHOT_VERSION_EXISTS_ERROR =
  'A snapshot with this version name already exists. Please enter a unique Snapshot Version.'

export type BaselineVersionSplit = Readonly<{
  matching: ReadonlyArray<Service>
  notMatching: ReadonlyArray<Service>
}>

/**
 * Returns the error of a snapshot version, or `undefined` for a valid one. An empty version has no error: the field is
 * required, and "Create Snapshot" stays disabled while it is empty.
 */
export function getSnapshotVersionError(
  snapshotVersion: VersionKey,
  baselineVersion: VersionKey,
  createdSnapshotVersions: ReadonlyArray<VersionKey>,
): string | undefined {
  const restrictedSymbolsCheck = checkVersionRestrictedSymbols(snapshotVersion)
  if (typeof restrictedSymbolsCheck === 'string') {
    return restrictedSymbolsCheck
  }
  if (snapshotVersion !== '' && snapshotVersion === getPreviousVersionOptionLabel(baselineVersion)) {
    return SNAPSHOT_VERSION_EQUALS_BASELINE_ERROR
  }
  if (createdSnapshotVersions.includes(snapshotVersion)) {
    return SNAPSHOT_VERSION_EXISTS_ERROR
  }
  return undefined
}

/**
 * Splits the services by whether their baseline package holds the baseline version. With "No previous version" every
 * service matches, since the snapshot compares none of them with a previous version.
 */
export function splitByBaselineVersion(
  services: ReadonlyArray<Service>,
  baselineVersion: VersionKey,
): BaselineVersionSplit {
  const isMatching = ({ baseline }: Service): boolean =>
    baselineVersion === NO_PREVIOUS_VERSION_OPTION ||
    (baseline?.versions.some(({ versionKey }) => versionKey === baselineVersion) ?? false)
  return {
    matching: services.filter(isMatching),
    notMatching: services.filter(service => !isMatching(service)),
  }
}

/**
 * Lists the baseline versions of all services. The flags of a version come from the selected services that hold it,
 * since the snapshot compares no others with it, or from every service while no selected one holds it.
 */
export function getSnapshotBaselineOptions(
  services: ReadonlyArray<Service>,
  selectedServiceKeys: ReadonlyArray<ServiceKey>,
  appApiProcessorVersion: string | undefined,
): BaselineOptions {
  const { versionKeys, flagsByVersionKey } = toBaselineOptions(services, appApiProcessorVersion)
  const selectedOptions = toBaselineOptions(
    services.filter(({ key }) => selectedServiceKeys.includes(key)),
    appApiProcessorVersion,
  )
  // A version without problems has no flags, so only the version keys show that a selected service holds it
  const selectedVersionKeys = new Set(selectedOptions.versionKeys)
  return {
    versionKeys: versionKeys,
    flagsByVersionKey: new Map([
      ...[...flagsByVersionKey].filter(([versionKey]) => !selectedVersionKeys.has(versionKey)),
      ...selectedOptions.flagsByVersionKey,
    ]),
  }
}
