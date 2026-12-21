import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'

import type { Package } from '@netcracker/qubership-apihub-ui-shared/entities/packages'

import {
  type CatalogItemDto,
  CatalogItemKinds,
  type LibraryCatalogItem,
  toLibraryCatalogItems,
} from '@portal/entities/libraries'
import { getCatalogItems, getDescendantGroups, type LibrariesOptions } from './catalog/useCatalogItems'
import { useLibrariesEnabled } from './useLibrariesEnabled'
import { PACKAGES_QUERY_KEY } from './usePackages'

const LIBRARIES_QUERY_KEY = 'libraries'
const EMPTY_LIBRARIES: LibraryCatalogItem[] = []
const EMPTY_GROUPS: Package[] = []

type LibrariesResult = {
  libraries: LibraryCatalogItem[]
}

type InvalidateLibraries = () => Promise<void>

type UseLibrariesOptions = LibrariesOptions & {
  enabled?: boolean
}

type LibrariesQueryResult = LibrariesResult & {
  dashboards: readonly CatalogItemDto[]
  groups: Package[]
  isLoading: boolean
  error: Error | null
}

const EMPTY_DASHBOARDS: readonly CatalogItemDto[] = []

export function useLibraries({
  parentPackageId,
  includeDescendants = false,
  onlyFavorite = false,
  textFilter = '',
  lastReleaseVersionDetails = false,
  enabled: isEnabledByCaller = true,
}: UseLibrariesOptions): LibrariesQueryResult {
  const enabled = useLibrariesEnabled() && isEnabledByCaller
  const withDescendants = !!parentPackageId && includeDescendants
  const { data: groups = EMPTY_GROUPS, isInitialLoading: areGroupsLoading, error: groupsError } = useQuery<
    Package[],
    Error
  >({
    queryKey: [PACKAGES_QUERY_KEY, 'library-descendants', parentPackageId],
    queryFn: ({ signal }) => getDescendantGroups(parentPackageId!, signal),
    enabled: enabled && withDescendants,
  })
  const groupKeys = useMemo(() => groups.map(group => group.key), [groups])
  const options = { parentPackageId, includeDescendants, onlyFavorite, textFilter, lastReleaseVersionDetails }
  const key = [LIBRARIES_QUERY_KEY, options, withDescendants ? groupKeys : undefined]
  const canLoad = enabled && (!!parentPackageId || onlyFavorite) &&
    (!withDescendants || (!areGroupsLoading && !groupsError))
  const parents = withDescendants ? groups : EMPTY_GROUPS
  const dashboards = useQuery<CatalogItemDto[], Error>({
    queryKey: [...key, CatalogItemKinds.DASHBOARD],
    queryFn: ({ signal }) => getCatalogItems(CatalogItemKinds.DASHBOARD, options, parents, signal),
    enabled: canLoad,
  })
  const { data, isInitialLoading, error } = useQuery<LibrariesResult, Error>({
    queryKey: [...key, CatalogItemKinds.LIBRARY],
    queryFn: async ({ signal }) => ({
      libraries: toLibraryCatalogItems(await getCatalogItems(CatalogItemKinds.LIBRARY, options, parents, signal)),
    }),
    enabled: canLoad,
  })
  return {
    dashboards: dashboards.data ?? EMPTY_DASHBOARDS,
    libraries: data?.libraries ?? EMPTY_LIBRARIES,
    groups: withDescendants ? groups : EMPTY_GROUPS,
    isLoading: (withDescendants && areGroupsLoading) || isInitialLoading || dashboards.isInitialLoading,
    error: (withDescendants ? groupsError : null) ?? error ?? dashboards.error,
  }
}

export function useInvalidateLibraries(): InvalidateLibraries {
  const queryClient = useQueryClient()
  return useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: [LIBRARIES_QUERY_KEY] })
    queryClient.removeQueries({ queryKey: [LIBRARIES_QUERY_KEY], type: 'inactive' })
  }, [queryClient])
}
