import groupBy from 'lodash-es/groupBy'
import mapValues from 'lodash-es/mapValues'
import partition from 'lodash-es/partition'

import type { ServiceKey } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import {
  RELEASE_VERSION_STATUS,
  type VersionStatus,
} from '@netcracker/qubership-apihub-ui-shared/entities/version-status'
import {
  checkReleaseVersionFormat,
  checkVersionRestrictedSymbols,
} from '@netcracker/qubership-apihub-ui-shared/utils/validations'

import type { VersionKey } from '@agents/entities/keys'
import { hasPromotionGrant } from '@agents/entities/services'
import type { ServiceToPromote } from './servicesToPromote'

export const PROMOTION_VERSION_EQUALS_BASELINE_ERROR = 'The version must not be the same as the previous one'

export type VersionPatternSplit = Readonly<{
  matching: ReadonlyArray<ServiceToPromote>
  notMatching: ReadonlyArray<ServiceToPromote>
  promotableServiceKeys: ReadonlySet<ServiceKey>
}>

export function getPromotionVersionError(
  version: VersionKey,
  servicesToPromote: ReadonlyArray<ServiceToPromote>,
  selectedServiceKeys: ReadonlyArray<ServiceKey>,
): string | undefined {
  const restrictedSymbolsCheck = checkVersionRestrictedSymbols(version)
  if (typeof restrictedSymbolsCheck === 'string') {
    return restrictedSymbolsCheck
  }
  const equalsSelectedBaselineVersion = servicesToPromote.some(({ service, baselineVersion }) =>
    baselineVersion === version && selectedServiceKeys.includes(service.key),
  )
  // A service with no previous version has an empty baseline version, which an empty field must not match
  if (version !== '' && equalsSelectedBaselineVersion) {
    return PROMOTION_VERSION_EQUALS_BASELINE_ERROR
  }
  return undefined
}

export function splitByVersionPattern(
  servicesToPromote: ReadonlyArray<ServiceToPromote>,
  version: VersionKey,
  status: VersionStatus,
): VersionPatternSplit {
  const isMatching = (serviceToPromote: ServiceToPromote): boolean =>
    status !== RELEASE_VERSION_STATUS || matchesVersionPattern(serviceToPromote, version)
  const [matching, notMatching] = partition(servicesToPromote, isMatching)
  return {
    matching: matching,
    notMatching: notMatching,
    promotableServiceKeys: new Set(
      matching
        .filter(serviceToPromote => isPromotable(serviceToPromote, status))
        .map(({ service }) => service.key),
    ),
  }
}

export function getServiceKeysByBaselineVersion(
  servicesToPromote: ReadonlyArray<ServiceToPromote>,
  serviceKeys: ReadonlyArray<ServiceKey>,
): Record<VersionKey, ServiceKey[]> {
  const selectedServicesToPromote = servicesToPromote.filter(({ service }) => serviceKeys.includes(service.key))
  return mapValues(
    groupBy(selectedServicesToPromote, ({ baselineVersion }) => baselineVersion),
    group => group.map(({ service }) => service.key),
  )
}

function matchesVersionPattern({ service }: ServiceToPromote, version: VersionKey): boolean {
  // Every service to promote has a baseline package; the guard narrows the type
  if (!service.baseline) {
    return false
  }
  try {
    return checkReleaseVersionFormat(version, service.baseline.releaseVersionPattern) === true
  } catch {
    // The browser cannot compile some Go patterns; such a pattern lets the version match, and the portal backend
    // checks a release version itself
    return true
  }
}

function isPromotable(
  { service, snapshotHasErrors, snapshotChangelogHasErrors }: ServiceToPromote,
  status: VersionStatus,
): boolean {
  const hasSnapshotErrors = snapshotHasErrors || snapshotChangelogHasErrors
  return hasPromotionGrant(service, status) && (status !== RELEASE_VERSION_STATUS || !hasSnapshotErrors)
}
