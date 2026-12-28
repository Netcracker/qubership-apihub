import type { DashboardVersionDto } from '@portal/entities/libraryDashboards'

export type DashboardRevisionPatch = { status?: DashboardVersionDto['status']; labels?: string[] }

export function getRevisionPatch(
  original: Pick<DashboardVersionDto, 'status' | 'labels'>,
  status: DashboardVersionDto['status'],
  input: readonly string[],
): DashboardRevisionPatch {
  const labels = input.map(value => value.trim()).filter(Boolean)
  const patch: DashboardRevisionPatch = {}
  if (status !== original.status) {
    patch.status = status
  }
  if (JSON.stringify(labels) !== JSON.stringify(original.labels ?? [])) {
    patch.labels = labels
  }
  return patch
}
