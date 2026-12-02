import type { DiscoveryStatus } from './statuses'
import { NONE_DISCOVERY_STATUS } from './statuses'
import type { AgentKey, NamespaceKey, PackageKey, ServiceKey, VersionKey, WorkspaceKey } from './keys'
import {
  RELEASE_VERSION_STATUS,
  type VersionStatuses,
} from '@netcracker/qubership-apihub-ui-shared/entities/version-status'
import type { PackageVersion } from '@netcracker/qubership-apihub-ui-shared/entities/versions'
import type { Spec, SpecDto } from '@netcracker/qubership-apihub-ui-shared/entities/specs'
import { toSpec } from '@netcracker/qubership-apihub-ui-shared/entities/specs'
import { getPackageVersionsList } from '@netcracker/qubership-apihub-ui-shared/hooks/versions/usePackageVersions'
import { isNotEmpty } from '@netcracker/qubership-apihub-ui-shared/utils/arrays'
import { API_V2, requestJson, requestVoid } from '@netcracker/qubership-apihub-ui-shared/utils/requests'
import { getSplittedVersionKey } from '@netcracker/qubership-apihub-ui-shared/utils/versions'

export type Services = {
  status: DiscoveryStatus
  services: ReadonlyArray<Service>
}

export type Service = Readonly<{
  key: ServiceKey
  specs: ReadonlyArray<Spec>
  labels?: ServiceLabels
  availablePromoteStatuses?: VersionStatuses
  baseline?: Baseline
}>

type Baseline = Readonly<{
  packageKey: PackageKey
  name: string
  versions: ReadonlyArray<BaselineVersion>
  url: string
  /** A regular expression; never empty. */
  releaseVersionPattern: string
}>

export type BaselineVersion = Readonly<{
  versionKey: VersionKey
  hasErrors: boolean
  changelogHasErrors: boolean
  apiProcessorVersion?: string
}>

export type ServiceDto = Readonly<{
  id: ServiceKey
  specs: ReadonlyArray<SpecDto>
  serviceLabels?: ServiceLabels
  availablePromoteStatuses?: VersionStatuses
  baseline?: BaselineDto
  proxyServerUrl?: string
}>

type BaselineDto = Readonly<{
  packageId: PackageKey
  name: string
  versions: ReadonlyArray<BaselineVersionDto>
  url: string
  // Absent when the pattern of the package is empty or the agent predates the field
  releaseVersionPattern?: string
}>

// The agents-backend sends a plain version key until it passes the error flags from the agent.
export type BaselineVersionDto =
  | VersionKey
  | Readonly<{
    version: VersionKey
    hasErrors?: boolean
    changelogHasErrors?: boolean
    apiProcessorVersion?: string
  }>

export type ServicesDto = Readonly<{
  status: DiscoveryStatus
  services: ReadonlyArray<ServiceDto>
}>

export const EMPTY_SERVICES: Services = {
  services: [],
  status: NONE_DISCOVERY_STATUS,
}

export type ServiceLabels = Record<string, string>

export const SERVICE_COMPONENT_LABEL_KEY = 'app.kubernetes.io/component'

/**
 * The number of release versions that discovery lists for a baseline package: the agent reads one page of this size,
 * newest first. A package that lists fewer has no other release version.
 */
export const BASELINE_VERSIONS_PAGE_SIZE = 100

/** A search of the release versions of one baseline package in the portal. */
export type BaselineVersionSearch = Readonly<{
  packageKey: PackageKey
  textFilter: string
}>

/** The release versions that a search found in one baseline package. */
export type FoundBaselineVersions = Readonly<{
  packageKey: PackageKey
  versions: ReadonlyArray<BaselineVersion>
}>

// The pattern that APIHUB gives a package without one
const DEFAULT_RELEASE_VERSION_PATTERN = '.*'

/** Formats a label of a service as `key: value`, the form the table shows and the search matches. */
export function getFormattedLabel(key: string, value: string): string {
  return `${key}: ${value}`
}

export function isService(value: Record<string, unknown>): value is Service {
  return value.specs instanceof Array
}

export function toServices(value: ServicesDto): Services {
  return {
    status: value.status,
    services: value.services.map(service => ({
      key: service.id,
      specs: service.specs?.map(spec => toSpec(spec, service.id, service?.proxyServerUrl)),
      baseline: service.baseline && {
        packageKey: service.baseline.packageId,
        name: service.baseline.name,
        versions: service.baseline.versions.map(toBaselineVersion),
        url: service.baseline.url,
        releaseVersionPattern: service.baseline.releaseVersionPattern || DEFAULT_RELEASE_VERSION_PATTERN,
      },
      labels: service.serviceLabels,
      availablePromoteStatuses: service.availablePromoteStatuses,
    })),
  }
}

export type ProxyServer = Partial<{
  url: string
  description: string
}>

export async function getServices(
  agentId: AgentKey,
  namespaceKey: NamespaceKey,
  workspaceKey: WorkspaceKey,
  onlyWithSpecs: boolean = false,
  prefix: string,
): Promise<ServicesDto> {
  const servicesDto = await requestJson<ServicesDto>(
    `/agents/${agentId}/namespaces/${namespaceKey}/workspaces/${workspaceKey}/services`,
    {
      method: 'get',
    },
    { basePath: `${prefix}${API_V2}` },
  )
  if (onlyWithSpecs) {
    return {
      ...servicesDto,
      services: servicesDto.services.filter(({ specs }) => isNotEmpty(specs)),
    }
  }
  return servicesDto
}

export async function runServiceDiscovery(
  agentId: AgentKey,
  namespaceKey: NamespaceKey,
  workspaceKey: WorkspaceKey,
  prefix: string,
): Promise<void> {
  return await requestVoid(`/agents/${agentId}/namespaces/${namespaceKey}/workspaces/${workspaceKey}/discover`, {
      method: 'post',
    },
    { basePath: `${prefix}${API_V2}` },
  )
}

/**
 * Runs each search in the release versions of its baseline package in the portal. Rejects when one search fails, so
 * that the query retries them all: a package left out would put its services under "Not Matching Baseline Version"
 * for a version the package holds.
 */
export async function findBaselineVersions(
  searches: ReadonlyArray<BaselineVersionSearch>,
  signal?: AbortSignal,
): Promise<ReadonlyArray<FoundBaselineVersions>> {
  const versionLists = await Promise.all(searches.map(({ packageKey, textFilter }) =>
    getPackageVersionsList(
      packageKey,
      [RELEASE_VERSION_STATUS],
      textFilter,
      undefined,
      undefined,
      BASELINE_VERSIONS_PAGE_SIZE,
      0,
      signal,
    ),
  ))
  return versionLists.map((versions, index) => ({
    packageKey: searches[index].packageKey,
    versions: versions.map(toFoundBaselineVersion),
  }))
}

function toFoundBaselineVersion(
  { key, hasErrors, changelogHasErrors, apiProcessorVersion }: PackageVersion,
): BaselineVersion {
  return {
    versionKey: getSplittedVersionKey(key).versionKey,
    hasErrors: hasErrors ?? false,
    changelogHasErrors: changelogHasErrors ?? false,
    apiProcessorVersion: apiProcessorVersion,
  }
}

function toBaselineVersion(value: BaselineVersionDto): BaselineVersion {
  if (typeof value === 'string') {
    return {
      versionKey: getSplittedVersionKey(value).versionKey,
      hasErrors: false,
      changelogHasErrors: false,
    }
  }
  return {
    versionKey: getSplittedVersionKey(value.version).versionKey,
    hasErrors: value.hasErrors ?? false,
    changelogHasErrors: value.changelogHasErrors ?? false,
    apiProcessorVersion: value.apiProcessorVersion,
  }
}
