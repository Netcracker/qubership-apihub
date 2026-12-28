import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

import {
  LIBRARY_DASHBOARD_CONFIGURE_PATTERN,
  LIBRARY_DASHBOARD_PATH_PATTERN,
  LIBRARY_DASHBOARD_SETTINGS_PATTERN,
} from '@portal/routes'

export type DashboardSettingsTab = 'general' | 'versions' | 'members'

export function parseDashboardVersion(value: string): { name: string; revision?: number } | undefined {
  const match = /^([^@\s]+)(?:@([1-9]\d*))?$/.exec(value)
  if (!match || match[1] === '.' || match[1] === '..') {
    return undefined
  }
  if (match[2] && Number(match[2]) > 2147483647) {
    return undefined
  }
  return match[2] ? { name: match[1], revision: Number(match[2]) } : { name: match[1] }
}

export function getDashboardApiPath(id: string, version?: string): string {
  return `/dashboards/${encodeURIComponent(id)}${version ? `/versions/${encodeURIComponent(version)}` : ''}`
}

export function getClassChangesPath(id: string, pin: string, classId: string): string {
  return getDashboardPath(id, pin, `classes/${encodeURIComponent(classId)}/changes`)
}

export function getDashboardClassPath(id: string, pin: string, classId: string, usedOnly: boolean): string {
  return `${getDashboardPath(id, pin, 'classes')}/${encodeURIComponent(classId)}?usedOnly=${usedOnly}`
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
