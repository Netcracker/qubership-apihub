import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

import {
  LIBRARY_DASHBOARD_CONFIGURE_PATTERN,
  LIBRARY_DASHBOARD_PATH_PATTERN,
  LIBRARY_DASHBOARD_SETTINGS_PATTERN,
} from '@portal/routes'

export type DashboardSettingsTab = 'general' | 'versions' | 'members'

export function parseDashboardVersion(value: string): { name: string; revision?: number } | undefined {
  const match = /^([^@]+)(?:@([1-9]\d*))?$/.exec(value)
  if (!match) {
    return undefined
  }
  const [, name, revision] = match
  if (name !== name.trim() || /[^\S ]/.test(name) || hasControlCharacter(name)) {
    return undefined
  }
  if (name.split('/').some(part => part === '.' || part === '..')) {
    return undefined
  }
  if (revision && Number(revision) > 2147483647) {
    return undefined
  }
  return revision ? { name: name, revision: Number(revision) } : { name }
}

export function getDashboardApiPath(id: string, version?: string): string {
  return `/dashboards/${encodeURIComponent(id)}${version ? `/versions/${encodeURIComponent(version)}` : ''}`
}

export function getClassChangesPath(id: string, pin: string, classId: string): string {
  return getDashboardPath(id, pin, `classes/${encodeURIComponent(classId)}/changes`)
}

export function getDashboardClassPath(
  id: string,
  pin: string,
  classId: string,
  usedOnly: boolean,
  source?: string | null,
): string {
  const params = new URLSearchParams({ usedOnly: String(usedOnly) })
  if (source) {
    params.set('source', source)
  }
  return `${getDashboardPath(id, pin, 'classes')}/${encodeURIComponent(classId)}?${params}`
}

export function getConfigurePath(id: string, from?: string): string {
  return `${getDashboardPath(id)}/${LIBRARY_DASHBOARD_CONFIGURE_PATTERN}${
    from ? `?from=${encodeURIComponent(from)}` : ''
  }`
}

export function getDashboardSettingsPath(id: Key, tab: DashboardSettingsTab = 'general'): string {
  return `${getDashboardPath(id)}/${LIBRARY_DASHBOARD_SETTINGS_PATTERN}/${tab}`
}

export function getDashboardPath(id: string, version?: string, section = 'overview'): string {
  const root = LIBRARY_DASHBOARD_PATH_PATTERN.replace(':dashboardId', encodeURIComponent(id))
  return version ? `${root}/versions/${encodeURIComponent(version)}/${section}` : root
}

function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    if (code < 32 || code === 127) {
      return true
    }
  }
  return false
}
