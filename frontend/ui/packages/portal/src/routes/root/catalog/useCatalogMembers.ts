import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import type { IsError, IsLoading, IsSuccess } from '@netcracker/qubership-apihub-ui-shared/utils/aliases'

import {
  type AddPackageMemberPropsDto,
  type ChangePackageMemberDto,
  type ChangeRoleAction,
  type PackageMembers,
  type PackageMembersDto,
  toPackageMembers,
} from '@portal/routes/root/PortalPage/PackageSettingsPage/package-settings'
import { LIBRARIES_API_BASE_PATH, portalRequestJson, portalRequestVoid } from '@portal/utils/requests'

import { catalogMembersQueryKey, catalogRolesQueryKey, dashboardQueryKey, libraryQueryKey } from './catalogQueryKeys'
import { invalidateCatalogQueries } from './invalidateCatalogQueries'
import { useInvalidateCatalogActivity } from './useCatalogActivity'

const EMPTY_MEMBERS: PackageMembers = []

type DeleteCatalogMember = (data: DeleteCatalogMemberData) => Promise<void>
type ChangeCatalogMemberRole = (data: ChangeCatalogMemberRoleData) => Promise<void>
type AddCatalogMembers = (data: AddCatalogMembersData) => Promise<void>
type InvalidateCatalogAccessControl = (catalogItemId: Key) => Promise<void>

type DeleteCatalogMemberData = {
  catalogItemId: Key
  userId: Key
}

type ChangeCatalogMemberRoleData = {
  catalogItemId: Key
  userId: Key
  roleId: Key
  action: ChangeRoleAction
}

type AddCatalogMembersData = {
  catalogItemId: Key
} & AddPackageMemberPropsDto

export function useCatalogMembers(
  catalogItemId: Key,
  enabled = true,
): [PackageMembers, IsLoading, Error | null] {
  const { data, isInitialLoading, error } = useQuery<PackageMembersDto, Error, PackageMembers>({
    queryKey: catalogMembersQueryKey(catalogItemId),
    queryFn: ({ signal }) => getCatalogMembers(catalogItemId, signal),
    enabled: !!catalogItemId && enabled,
    select: value =>
      toPackageMembers({
        members: value.members.map(member => ({
          ...member,
          roles: [...member.roles.filter(role => !role.inheritance), ...member.roles.filter(role => role.inheritance)],
        })),
      }),
  })

  return [
    data ?? EMPTY_MEMBERS,
    isInitialLoading,
    error,
  ]
}

async function getCatalogMembers(
  catalogItemId: Key,
  signal?: AbortSignal,
): Promise<PackageMembersDto> {
  return await portalRequestJson<PackageMembersDto>(
    catalogMembersPath(catalogItemId),
    {
      method: 'GET',
    },
    {
      basePath: LIBRARIES_API_BASE_PATH,
      suppressGlobalError: true,
    },
    signal,
  )
}

export function useDeleteCatalogMember(): [DeleteCatalogMember, IsLoading] {
  const invalidateCatalogAccessControl = useInvalidateCatalogAccessControl()

  const { mutateAsync, isLoading } = useMutation<void, Error, DeleteCatalogMemberData>({
    mutationFn: ({ catalogItemId, userId }) => deleteCatalogMember(catalogItemId, userId),
    onSuccess: (_, { catalogItemId }) => invalidateCatalogAccessControl(catalogItemId),
  })
  return [mutateAsync, isLoading]
}

async function deleteCatalogMember(
  catalogItemId: Key,
  userId: Key,
): Promise<void> {
  return await portalRequestVoid(
    catalogMembersPath(catalogItemId, userId),
    {
      method: 'DELETE',
    },
    {
      basePath: LIBRARIES_API_BASE_PATH,
      suppressGlobalError: true,
    },
  )
}

export function useChangeCatalogMemberRole(): [ChangeCatalogMemberRole, IsLoading, IsSuccess] {
  const invalidateCatalogAccessControl = useInvalidateCatalogAccessControl()

  const { mutateAsync, isLoading, isSuccess } = useMutation<void, Error, ChangeCatalogMemberRoleData>({
    mutationFn: ({ catalogItemId, userId, roleId, action }) =>
      changeCatalogMemberRole(catalogItemId, userId, {
        roleId: roleId,
        action: action,
      }),
    onSuccess: (_, { catalogItemId }) => invalidateCatalogAccessControl(catalogItemId),
  })

  return [mutateAsync, isLoading, isSuccess]
}

async function changeCatalogMemberRole(
  catalogItemId: Key,
  userId: Key,
  value: ChangePackageMemberDto,
): Promise<void> {
  return await portalRequestVoid(
    catalogMembersPath(catalogItemId, userId),
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(value),
    },
    {
      basePath: LIBRARIES_API_BASE_PATH,
      suppressGlobalError: true,
    },
  )
}

export function useAddCatalogMembers(): [AddCatalogMembers, IsLoading, IsSuccess, IsError] {
  const invalidateCatalogAccessControl = useInvalidateCatalogAccessControl()

  const { mutateAsync, isLoading, isSuccess, isError } = useMutation<void, Error, AddCatalogMembersData>({
    mutationFn: ({ catalogItemId, emails, roleIds }) =>
      portalRequestVoid(
        catalogMembersPath(catalogItemId),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ emails, roleIds }),
        },
        { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true },
      ),
    onSettled: (_, __, { catalogItemId }) => invalidateCatalogAccessControl(catalogItemId),
  })

  return [
    mutateAsync,
    isLoading,
    isSuccess,
    isError,
  ]
}

function useInvalidateCatalogAccessControl(): InvalidateCatalogAccessControl {
  const client = useQueryClient()
  const invalidateActivityHistory = useInvalidateCatalogActivity()

  return async catalogItemId => {
    await Promise.all([
      invalidateCatalogQueries(client, { queryKey: libraryQueryKey(catalogItemId), exact: true }),
      invalidateCatalogQueries(client, { queryKey: dashboardQueryKey(catalogItemId), exact: true }),
      invalidateCatalogQueries(client, { queryKey: catalogMembersQueryKey(catalogItemId) }),
      invalidateCatalogQueries(client, { queryKey: catalogRolesQueryKey(catalogItemId) }),
      invalidateActivityHistory(catalogItemId),
    ])
  }
}

function catalogMembersPath(catalogItemId: Key, userId?: Key): string {
  const path = `/catalog/${encodeURIComponent(catalogItemId)}/members`
  return userId === undefined ? path : `${path}/${encodeURIComponent(userId)}`
}
