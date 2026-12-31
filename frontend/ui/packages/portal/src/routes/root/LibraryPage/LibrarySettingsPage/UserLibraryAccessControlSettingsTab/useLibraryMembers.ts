import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import type { IsError, IsLoading, IsSuccess } from '@netcracker/qubership-apihub-ui-shared/utils/aliases'

import { libraryQueryKey } from '@portal/routes/root/LibraryPage/libraryQueryKeys'
import { useInvalidateLibraryActivityHistory } from '@portal/routes/root/LibraryPage/useLibraryActivityHistory'
import {
  type AddPackageMemberPropsDto,
  type ChangePackageMemberDto,
  type ChangeRoleAction,
  type PackageMembers,
  type PackageMembersDto,
  toPackageMembers,
} from '@portal/routes/root/PortalPage/PackageSettingsPage/package-settings'
import { useInvalidateLibrary } from '@portal/routes/root/useLibrary'
import { LIBRARIES_API_BASE_PATH, portalRequestJson, portalRequestVoid } from '@portal/utils/requests'

type DeleteLibraryMember = (data: DeleteLibraryMemberData) => Promise<void>
type ChangeLibraryMemberRole = (data: ChangeLibraryMemberRoleData) => Promise<void>
type AddLibraryMembers = (data: AddLibraryMembersData) => Promise<void>
type InvalidateLibraryAccessControl = (libraryId: Key) => Promise<void>

type DeleteLibraryMemberData = {
  libraryId: Key
  userId: Key
}

type ChangeLibraryMemberRoleData = {
  libraryId: Key
  userId: Key
  roleId: Key
  action: ChangeRoleAction
}

type AddLibraryMembersData = {
  libraryId: Key
} & AddPackageMemberPropsDto

export function useLibraryMembers(
  libraryId: Key,
  enabled = true,
): [PackageMembers, IsLoading, Error | null] {
  const { data, isInitialLoading, error } = useQuery<PackageMembersDto, Error, PackageMembers>({
    queryKey: [...libraryQueryKey(libraryId), 'members'],
    queryFn: ({ signal }) => getLibraryMembers(libraryId, signal),
    enabled: !!libraryId && enabled,
    select: value =>
      toPackageMembers({
        members: value.members.map(member => ({
          ...member,
          roles: [...member.roles.filter(role => !role.inheritance), ...member.roles.filter(role => role.inheritance)],
        })),
      }),
  })

  return [
    data ?? [],
    isInitialLoading,
    error,
  ]
}

async function getLibraryMembers(
  libraryId: Key,
  signal?: AbortSignal,
): Promise<PackageMembersDto> {
  return await portalRequestJson<PackageMembersDto>(
    catalogMembersPath(libraryId),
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

export function useDeleteLibraryMember(): [DeleteLibraryMember, IsLoading] {
  const invalidateLibraryAccessControl = useInvalidateLibraryAccessControl()

  const { mutateAsync, isLoading } = useMutation<void, Error, DeleteLibraryMemberData>({
    mutationFn: ({ libraryId, userId }) => deleteLibraryMember(libraryId, userId),
    onSuccess: (_, { libraryId }) => invalidateLibraryAccessControl(libraryId),
  })
  return [mutateAsync, isLoading]
}

async function deleteLibraryMember(
  libraryId: Key,
  userId: Key,
): Promise<void> {
  return await portalRequestVoid(
    catalogMembersPath(libraryId, userId),
    {
      method: 'DELETE',
    },
    {
      basePath: LIBRARIES_API_BASE_PATH,
      suppressGlobalError: true,
    },
  )
}

export function useChangeLibraryMemberRole(): [ChangeLibraryMemberRole, IsLoading, IsSuccess] {
  const invalidateLibraryAccessControl = useInvalidateLibraryAccessControl()

  const { mutateAsync, isLoading, isSuccess } = useMutation<void, Error, ChangeLibraryMemberRoleData>({
    mutationFn: ({ libraryId, userId, roleId, action }) =>
      changeLibraryMemberRole(libraryId, userId, {
        roleId: roleId,
        action: action,
      }),
    onSuccess: (_, { libraryId }) => invalidateLibraryAccessControl(libraryId),
  })

  return [mutateAsync, isLoading, isSuccess]
}

async function changeLibraryMemberRole(
  libraryId: Key,
  userId: Key,
  value: ChangePackageMemberDto,
): Promise<void> {
  return await portalRequestVoid(
    catalogMembersPath(libraryId, userId),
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

export function useAddLibraryMembers(): [AddLibraryMembers, IsLoading, IsSuccess, IsError] {
  const invalidateLibraryAccessControl = useInvalidateLibraryAccessControl()

  const { mutateAsync, isLoading, isSuccess, isError } = useMutation<void, Error, AddLibraryMembersData>({
    mutationFn: ({ libraryId, emails, roleIds }) =>
      portalRequestVoid(
        catalogMembersPath(libraryId),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ emails, roleIds }),
        },
        { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true },
      ),
    onSettled: (_, __, { libraryId }) => invalidateLibraryAccessControl(libraryId),
  })

  return [
    mutateAsync,
    isLoading,
    isSuccess,
    isError,
  ]
}

function useInvalidateLibraryAccessControl(): InvalidateLibraryAccessControl {
  const client = useQueryClient()
  const invalidateLibrary = useInvalidateLibrary()
  const invalidateActivityHistory = useInvalidateLibraryActivityHistory()

  return async libraryId => {
    const queryKey = libraryQueryKey(libraryId)
    await Promise.all([
      invalidateLibrary(libraryId),
      client.invalidateQueries({ queryKey: [...queryKey, 'members'], refetchType: 'all' }),
      client.invalidateQueries({ queryKey: [...queryKey, 'roles'], refetchType: 'all' }),
      invalidateActivityHistory(libraryId),
    ])
  }
}

function catalogMembersPath(libraryId: Key, userId?: Key): string {
  const path = `/catalog/${encodeURIComponent(libraryId)}/members`
  return userId === undefined ? path : `${path}/${encodeURIComponent(userId)}`
}
