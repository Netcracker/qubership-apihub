import { http, HttpResponse, passthrough, type PathParams } from 'msw'

import {
  getMockVersionFlags,
  type MockVersionFlags,
} from '@netcracker/qubership-apihub-ui-shared/mocks/mock-version-flags'
import { patchJsonResponse } from '@netcracker/qubership-apihub-ui-shared/mocks/patch-json-response'
import {
  COMPLETE_PUBLISH_STATUS,
  ERROR_PUBLISH_STATUS,
  type PublishDetailsDto,
} from '@netcracker/qubership-apihub-ui-shared/utils/packages-builder'

import type { PublishConfigDto } from '@agents/entities/publish-config'
import type { ServicePublishInfoDto } from '@agents/entities/service-publish-info'
import type { SnapshotPublicationInfoDto } from '@agents/entities/snapshot-publication-info'
import type { PublishSnapshotRequestDto } from '@agents/entities/snapshots'

// A snapshot whose name contains the marker gets a failed comparison in the snapshot version of each service.
const MOCK_COMPARISON_ERRORS_MARKER = 'errors-comparison'
// A snapshot whose name contains the marker gets a failed publication of each service, though the backend publishes it.
const MOCK_PUBLISH_FAILED_MARKER = 'errors-agent-publish-failed'
const MOCK_PUBLISH_FAILED_MESSAGE = 'Mock publication failure: the build of this service failed.'
// A snapshot whose name contains the marker gets a failed publication of its first service, though the backend
// publishes it.
const MOCK_FIRST_PUBLISH_FAILED_MARKER = 'errors-agent-first-publish-failed'
// A snapshot whose name contains the marker fails its first create request; the same request sent again reaches
// the backend.
const MOCK_CREATE_FAILED_MARKER = 'errors-agent-create-failed'
const MOCK_CREATE_FAILED_MESSAGE = 'Mock failure of the create request.'
// A snapshot whose name contains the marker gets one breaking change more in the comparison of its first service.
const MOCK_BREAKING_CHANGE_MARKER = 'changes-breaking'

// The publications of the runs started with a publication failure marker. The statuses poll carries only publish ids.
const failedPublishIds = new Set<string>()
const failedCreateVersions = new Set<string>()
// The service publications of the runs whose name sets version flags, with those flags
const flaggedPublications = new Map<string, MockVersionFlags>()

export const snapshotHandlers = [
  http.get(
    '*/api/v2/agents/:agentId/namespaces/:namespaceId/workspaces/:workspaceKey/snapshots/:snapshotKey',
    ({ request, params }) => {
      const snapshotKey = String(params.snapshotKey)
      const hasComparisonErrors = snapshotKey.includes(MOCK_COMPARISON_ERRORS_MARKER)
      const hasBreakingChange = snapshotKey.includes(MOCK_BREAKING_CHANGE_MARKER)
      if (!hasComparisonErrors && !hasBreakingChange) {
        return passthrough()
      }
      return patchJsonResponse<SnapshotPublicationInfoDto>(request, snapshot => ({
        ...snapshot,
        services: snapshot.services.map((service, index) => ({
          ...service,
          changelogHasErrors: hasComparisonErrors || service.changelogHasErrors,
          changes: hasBreakingChange && index === 0 ? withBreakingChange(service.changes) : service.changes,
        })),
      }))
    },
  ),

  // Create Snapshot and Promote Version: fails the first create request of a version with the create failure marker,
  // and remembers the failed service publications of a run with a publication failure marker and the flagged ones of
  // a run whose name sets version flags
  http.post<PathParams, PublishSnapshotRequestDto>(
    '*/api/v2/agents/:agentId/namespaces/:namespaceId/workspaces/:workspaceKey/snapshots',
    async ({ request }) => {
      const { version } = await request.clone().json()
      if (version.includes(MOCK_CREATE_FAILED_MARKER) && !failedCreateVersions.has(version)) {
        failedCreateVersions.add(version)
        return HttpResponse.json({ status: 500, message: MOCK_CREATE_FAILED_MESSAGE }, { status: 500 })
      }
      const flags = getMockVersionFlags(version)
      const hasPublishFailedMarker =
        version.includes(MOCK_PUBLISH_FAILED_MARKER) || version.includes(MOCK_FIRST_PUBLISH_FAILED_MARKER)
      if (!hasPublishFailedMarker && !flags) {
        return passthrough()
      }
      return patchJsonResponse<PublishConfigDto>(request, config => {
        if (hasPublishFailedMarker) {
          getMockFailedPublishIds(version, config).forEach(publishId => failedPublishIds.add(publishId))
        }
        if (flags) {
          config.services.forEach(({ publishId }) => flaggedPublications.set(publishId, flags))
        }
        return config
      })
    },
  ),

  // Rewrites only the publications that are already final, so the 404 and the running ones of the poll stay real
  http.post(
    '*/api/v2/packages/:packageId/publish/statuses',
    ({ request }) => {
      if (failedPublishIds.size === 0 && flaggedPublications.size === 0) {
        return passthrough()
      }
      return patchJsonResponse<PublishDetailsDto[]>(request, statuses => statuses.map(toMockPublishDetails))
    },
  ),
]

function getMockFailedPublishIds(version: string, { services }: PublishConfigDto): ReadonlyArray<string> {
  const failedServices = version.includes(MOCK_PUBLISH_FAILED_MARKER) ? services : services.slice(0, 1)
  return failedServices.map(({ publishId }) => publishId)
}

function toMockPublishDetails(details: PublishDetailsDto): PublishDetailsDto {
  if (details.status !== COMPLETE_PUBLISH_STATUS) {
    return details
  }
  if (failedPublishIds.has(details.publishId)) {
    return {
      ...details,
      status: ERROR_PUBLISH_STATUS,
      message: MOCK_PUBLISH_FAILED_MESSAGE,
      hasErrors: false,
      changelogHasErrors: false,
    }
  }
  const flags = flaggedPublications.get(details.publishId)
  if (!flags) {
    return details
  }
  return {
    ...details,
    hasErrors: (details.hasErrors ?? false) || (flags.hasErrors ?? false),
    changelogHasErrors: (details.changelogHasErrors ?? false) || (flags.changelogHasErrors ?? false),
  }
}

function withBreakingChange(changes: ServicePublishInfoDto['changes']): ServicePublishInfoDto['changes'] {
  return changes && { ...changes, breaking: changes.breaking + 1 }
}
