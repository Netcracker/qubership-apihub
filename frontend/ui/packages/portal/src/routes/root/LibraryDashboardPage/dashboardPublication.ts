import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

import type { DashboardPublication, DashboardReference, DashboardVersionDto } from '@portal/entities/libraryDashboards'

import { parseDashboardVersion } from './dashboardPaths'

type DashboardPublicationDraft = Omit<DashboardPublication, 'labels'> & { labels: readonly string[] }

export function getDashboardPublication(id: Key, draft: DashboardPublicationDraft): DashboardPublication {
  const { version, status, jdeps } = draft
  const previousVersion = draft.previousVersion?.trim()
  const parsed = parseDashboardVersion(version)
  if (!parsed || parsed.revision) {
    throw new Error('Enter a version without spaces or a revision suffix.')
  }
  if (previousVersion && !parseDashboardVersion(previousVersion)) {
    throw new Error('Enter a valid previous version.')
  }
  const seen = new Set([id])
  const references = draft.references.map((ref): DashboardReference => {
    const { libraryId, dashboardId } = ref
    const key = (libraryId ?? dashboardId)?.trim()
    const refVersion = ref.version.trim()
    if (!key || (libraryId !== undefined && dashboardId !== undefined) || !refVersion) {
      throw new Error('Select one item and version per reference.')
    }
    if (seen.has(key)) {
      throw new Error('Remove duplicate references and references to this dashboard.')
    }
    if (dashboardId !== undefined && !parseDashboardVersion(refVersion)?.revision) {
      throw new Error('Choose an exact dashboard revision.')
    }
    seen.add(key)
    return dashboardId !== undefined
      ? { dashboardId: key, version: refVersion }
      : { libraryId: key, version: refVersion }
  })
  const labels = draft.labels.map(label => label.trim()).filter(Boolean)
  return {
    version: version,
    status: status,
    references: references,
    ...(labels.length && { labels: labels }),
    ...(previousVersion && { previousVersion: previousVersion }),
    ...(jdeps?.trim() && { jdeps: jdeps }),
  }
}

export function findPublishedRevision(
  buildId: string,
  revisions: readonly Pick<DashboardVersionDto, 'version' | 'buildId'>[],
): string {
  const revision = revisions.find(item => item.buildId === buildId)
  if (!revision) {
    throw new Error('Published revision unavailable. Refresh to retry.')
  }
  return revision.version
}
