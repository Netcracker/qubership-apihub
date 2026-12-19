export function normalizeTopLevelWorkspace(workspace?: string): string | undefined {
  const normalized = workspace?.trim()
  return normalized && !normalized.includes('.') ? normalized : undefined
}
