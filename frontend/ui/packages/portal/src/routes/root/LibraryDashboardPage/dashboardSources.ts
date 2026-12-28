import type { DashboardSource } from '@portal/entities/libraryDashboards'

export function getSourceKey(source: DashboardSource): string {
  return JSON.stringify([
    source.dashboardId,
    source.dashboardVersion,
    source.previousDashboardVersion,
    source.libraryId,
    source.version,
    source.previousVersion,
  ])
}

export function normalizeSource<T extends DashboardSource & { usedBy: readonly string[] | null }>(
  source: T,
): T & Readonly<{ paths: readonly (readonly string[])[]; usedBy: readonly string[] }> {
  return { ...source, paths: source.paths ?? [], usedBy: source.usedBy ?? [] }
}

export function getClassInventory<T extends { classId: string }>(rows: readonly T[]): T[] {
  const unique = new Map<string, T>()
  for (const row of rows) {
    if (!unique.has(row.classId)) {
      unique.set(row.classId, row)
    }
  }
  return [...unique.values()]
}

export function getClassQuery(page: number, limit: number, usedOnly: boolean): URLSearchParams {
  return new URLSearchParams({ limit: String(limit), page: String(page), usedOnly: String(usedOnly) })
}

export function matchesDashboardChange(
  row: DashboardSource & { classId?: string; changeCounts: Record<string, number> },
  search: string,
  severities: readonly string[],
): boolean {
  const query = search.trim().toLowerCase()
  return (!severities.length || severities.some(key => row.changeCounts?.[key] > 0)) &&
    (!query ||
      [
        row.classId,
        row.libraryId,
        row.dashboardId,
        row.dashboardVersion,
        row.previousDashboardVersion,
        row.version,
        row.previousVersion,
        ...(row.paths ?? []).flat(),
      ]
        .some(value => value?.toLowerCase().includes(query)))
}

export function shouldFetchMoreFilteredRows({
  filteredCount,
  hasNextPage,
  isFetchingNextPage,
  error,
}: {
  filteredCount: number
  hasNextPage?: boolean
  isFetchingNextPage: boolean
  error: Error | null
}): boolean {
  return filteredCount === 0 && hasNextPage === true && !isFetchingNextPage && error === null
}

export function formatSource(row: DashboardSource): string {
  const revision = row.dashboardVersion ?? row.previousDashboardVersion
  const dashboard = revision ? `${row.dashboardId} ${revision}` : row.dashboardId
  return `${dashboard} · ${row.libraryId} ${row.previousVersion ?? 'New'} → ${row.version ?? 'Removed'}`
}

export function groupSourceChanges<T extends DashboardSource>(rows: readonly T[]): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const key = getSourceKey(row)
    const group = groups.get(key)
    if (group) {
      group.push(row)
    } else {
      groups.set(key, [row])
    }
  }
  return groups
}
