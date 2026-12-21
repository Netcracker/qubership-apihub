import type { DashboardPublication, DashboardReference, DashboardVersionDto } from '@portal/entities/libraryDashboards'
import { parseDashboardVersion } from './dashboardPaths'

type Draft = Omit<DashboardPublication, 'labels'> & { labels: string }

export function getDashboardPublication(id: string, draft: Draft): DashboardPublication {
  const { version, previousVersion, status, references, jdeps } = draft
  const parsed = parseDashboardVersion(version)
  if (!parsed || parsed.revision) {
    throw new Error('Enter a version without spaces or a revision suffix.')
  }
  if (previousVersion && !parseDashboardVersion(previousVersion)) {
    throw new Error('Enter a valid previous version.')
  }
  const seen = new Set([id])
  for (const ref of references) {
    const key = ref.libraryId ?? ref.dashboardId
    if (!key?.trim() || !!ref.libraryId === !!ref.dashboardId || !ref.version.trim()) {
      throw new Error('Select one item and version per reference.')
    }
    if (seen.has(key)) {
      throw new Error('Remove duplicate references and references to this dashboard.')
    }
    if (ref.dashboardId && !parseDashboardVersion(ref.version)?.revision) {
      throw new Error('Choose an exact dashboard revision.')
    }
    seen.add(key)
  }
  const labels = draft.labels.split(',').map(label => label.trim()).filter(Boolean)
  return {
    version: version,
    status: status,
    references: references.map((item): DashboardReference => (item.dashboardId !== undefined
      ? { dashboardId: item.dashboardId, version: item.version }
      : { libraryId: item.libraryId, version: item.version }),
    ),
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
