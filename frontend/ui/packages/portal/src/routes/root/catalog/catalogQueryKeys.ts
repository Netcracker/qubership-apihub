import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

const LIBRARY_QUERY_KEY = 'library'
const DASHBOARD_QUERY_KEY = 'library-dashboard'

export const libraryQueryKey = (
  libraryId: Key | undefined,
): readonly ['library', Key | undefined] => [LIBRARY_QUERY_KEY, libraryId]

export const dashboardQueryKey = (
  dashboardId: Key | undefined,
): readonly ['library-dashboard', Key | undefined] => [DASHBOARD_QUERY_KEY, dashboardId]

export const catalogMembersQueryKey = (
  catalogItemId: Key,
): readonly ['library', Key, 'members'] => [LIBRARY_QUERY_KEY, catalogItemId, 'members']

export const catalogRolesQueryKey = (
  catalogItemId: Key,
): readonly ['library', Key, 'roles'] => [LIBRARY_QUERY_KEY, catalogItemId, 'roles']

export const catalogActivityQueryKey = (
  catalogItemId: Key,
): readonly ['library', Key, 'activity'] => [LIBRARY_QUERY_KEY, catalogItemId, 'activity']

export const dashboardPublicationQueryKey = (
  dashboardId: Key,
  buildId?: string,
): readonly ['library-dashboard', Key, 'publication', string | undefined] => [
  DASHBOARD_QUERY_KEY,
  dashboardId,
  'publication',
  buildId,
]

export const dashboardPublicationPinQueryKey = (
  dashboardId: Key,
  buildId?: string,
): readonly ['library-dashboard', Key, 'publication-pin', string | undefined] => [
  DASHBOARD_QUERY_KEY,
  dashboardId,
  'publication-pin',
  buildId,
]

export const COMPARISON_LIBRARIES_QUERY_KEY = ['libraries', 'comparison'] as const
