import type { LibraryClassDto } from '@portal/entities/libraries'

export function normalizeTopLevelWorkspace(workspace?: string): string | undefined {
  const normalized = workspace?.trim()
  return normalized && !normalized.includes('.') ? normalized : undefined
}

export function normalizeSearchLimit(limit: number): number | undefined {
  return Number.isInteger(limit) && limit >= 1 && limit <= 100 ? limit : undefined
}

export function normalizeJavaClassKinds(
  kinds?: readonly LibraryClassDto['kind'][],
): readonly LibraryClassDto['kind'][] | undefined {
  return kinds?.length ? [...new Set(kinds)].sort() : undefined
}
