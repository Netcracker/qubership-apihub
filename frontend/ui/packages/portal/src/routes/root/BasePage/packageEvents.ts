import type { SseFrame } from '@portal/utils/sse'
import { DRAFT_VERSION_STATUS, RELEASE_VERSION_STATUS } from '@netcracker/qubership-apihub-ui-shared/entities/version-status'
import type { VersionStatus } from '@netcracker/qubership-apihub-ui-shared/entities/version-status'
import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

export type PackagePublicationEventType = 'new-version' | 'new-revision'

export type PackagePublicationEvent = {
  id: string
  type: PackagePublicationEventType
  version: string
  revision: number
  status: VersionStatus
}

const TRACKED_EVENT_IDS_LIMIT = 1000

export function parsePackageEvent(packageId: Key, { event, data }: SseFrame): PackagePublicationEvent | null {
  if (event !== 'new-version' && event !== 'new-revision') {
    return null
  }

  let payload: unknown
  try {
    payload = JSON.parse(data)
  } catch {
    return null
  }

  if (typeof payload !== 'object' || payload === null) {
    return null
  }

  const { version, revision, status } = payload as Partial<Record<'version' | 'status', unknown> & { revision?: unknown }>
  if (typeof version !== 'string' || version.length === 0) {
    return null
  }
  if (!Number.isInteger(revision) || (revision as number) < 1) {
    return null
  }
  if (status !== DRAFT_VERSION_STATUS && status !== RELEASE_VERSION_STATUS) {
    return null
  }
  const revisionNumber = revision as number
  if (event === 'new-version' && revisionNumber !== 1) {
    return null
  }
  if (event === 'new-revision' && revisionNumber <= 1) {
    return null
  }

  const id = `${packageId}:${event}:${version}@${revisionNumber}`
  return {
    id: id,
    type: event,
    version: version,
    revision: revisionNumber,
    status: status,
  }
}

export class PublicationEventTracker {
  private eventIds = new Set<string>()

  has(event: PackagePublicationEvent): boolean {
    return this.eventIds.has(event.id)
  }

  add(event: PackagePublicationEvent): void {
    this.eventIds.add(event.id)
    if (this.eventIds.size > TRACKED_EVENT_IDS_LIMIT) {
      const oldestEventId = this.eventIds.values().next().value
      if (oldestEventId !== undefined) {
        this.eventIds.delete(oldestEventId)
      }
    }
  }

  reset(): void {
    this.eventIds = new Set()
  }
}
