import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { generatePath } from 'react-router'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import type { IsError, IsLoading, IsSuccess } from '@netcracker/qubership-apihub-ui-shared/utils/aliases'
import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import {
  useShowErrorNotification,
  useShowInfoNotification,
  useShowSuccessNotification,
} from '@portal/routes/root/BasePage/Notification'
import { useInvalidateLibraryActivityHistory } from '@portal/routes/root/LibraryPage/useLibraryActivityHistory'
import {
  ADD_CHANGE_ROLE_ACTION,
  type AddPackageMemberPropsDto,
  type ChangePackageMemberDto,
  type ChangeRoleAction,
  type PackageMembers,
  type PackageMembersDto,
  REMOVE_CHANGE_ROLE_ACTION,
  toPackageMembers,
} from '@portal/routes/root/PortalPage/PackageSettingsPage/package-settings'
import { LIBRARIES_API_BASE_PATH, portalRequestJson, portalRequestVoid } from '@portal/utils/requests'

export const LIBRARY_MEMBERS_QUERY_KEY = 'library-members-query-key'

type DeleteLibraryMember = (data: DeleteLibraryMemberData) => void
type ChangeLibraryMemberRole = (data: ChangeLibraryMemberRoleData) => void
type AddLibraryMembers = (data: AddLibraryMembersData) => void

type DeleteLibraryMemberData = {
  libraryId: Key
  userId: Key
  userName: string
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
    queryKey: [LIBRARY_MEMBERS_QUERY_KEY, libraryId],
    queryFn: () => getLibraryMembers(libraryId),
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
): Promise<PackageMembersDto> {
  const pathPattern = '/libraries/:libraryId/members'
  return await portalRequestJson<PackageMembersDto>(
    generatePath(pathPattern, {
      libraryId: libraryId,
    }),
    {
      method: 'GET',
    },
    {
      basePath: LIBRARIES_API_BASE_PATH,
    },
  )
}

export function useDeleteLibraryMember(): [DeleteLibraryMember, IsLoading] {
  const client = useQueryClient()
  const invalidateActivityHistory = useInvalidateLibraryActivityHistory()
  const showNotification = useShowSuccessNotification()
  const showErrorNotification = useShowErrorNotification()

  const { mutate, isLoading } = useMutation<void, Error, DeleteLibraryMemberData>({
    mutationFn: ({ libraryId, userId }) => deleteLibraryMember(libraryId, userId),
    onSuccess: (_, { libraryId, userName }) => {
      showNotification({ message: `Library member ${userName} has been deleted` })
      return Promise.all([
        client.invalidateQueries({
          queryKey: [LIBRARY_MEMBERS_QUERY_KEY, libraryId],
          refetchType: 'all',
        }),
        invalidateActivityHistory(libraryId),
      ])
    },
    onError: (error) => {
      if (!(error instanceof HttpError)) {
        showErrorNotification({ message: error?.message })
      }
    },
  })
  return [mutate, isLoading]
}

async function deleteLibraryMember(
  libraryId: Key,
  userId: Key,
): Promise<void> {
  const pathPattern = '/libraries/:libraryId/members/:userId'
  return await portalRequestVoid(
    generatePath(pathPattern, {
      libraryId: libraryId,
      userId: userId,
    }),
    {
      method: 'DELETE',
    },
    {
      basePath: LIBRARIES_API_BASE_PATH,
    },
  )
}

export function useChangeLibraryMemberRole(): [ChangeLibraryMemberRole, IsLoading, IsSuccess] {
  const client = useQueryClient()
  const invalidateActivityHistory = useInvalidateLibraryActivityHistory()
  const showInfoNotification = useShowInfoNotification()
  const showErrorNotification = useShowErrorNotification()

  const { mutate, isLoading, isSuccess } = useMutation<void, Error, ChangeLibraryMemberRoleData>({
    mutationFn: ({ libraryId, userId, roleId, action }) =>
      changeLibraryMemberRole(libraryId, userId, {
        roleId: roleId,
        action: action,
      }),
    onSuccess: async (_, { libraryId, userId, roleId, action }) => {
      const oppositeAction = action === ADD_CHANGE_ROLE_ACTION ? REMOVE_CHANGE_ROLE_ACTION : ADD_CHANGE_ROLE_ACTION
      showInfoNotification({
        message: 'The change has been saved',
        button: {
          title: 'Undo',
          onClick: async () => {
            try {
              await changeLibraryMemberRole(libraryId, userId, {
                roleId: roleId,
                action: oppositeAction,
              })
              await Promise.all([
                client.invalidateQueries({
                  queryKey: [LIBRARY_MEMBERS_QUERY_KEY, libraryId],
                  refetchType: 'all',
                }),
                invalidateActivityHistory(libraryId),
              ])
            } catch (error) {
              if (!(error instanceof HttpError)) {
                showErrorNotification({
                  message: error instanceof Error ? error.message : 'Unable to undo the role change',
                })
              }
            }
          },
        },
      })
      return Promise.all([
        client.invalidateQueries({
          queryKey: [LIBRARY_MEMBERS_QUERY_KEY, libraryId],
          refetchType: 'all',
        }),
        invalidateActivityHistory(libraryId),
      ])
    },
    onError: (error) => {
      if (!(error instanceof HttpError)) {
        showErrorNotification({ message: error?.message })
      }
    },
  })

  return [mutate, isLoading, isSuccess]
}

async function changeLibraryMemberRole(
  libraryId: Key,
  userId: Key,
  value: ChangePackageMemberDto,
): Promise<void> {
  const pathPattern = '/libraries/:libraryId/members/:userId'
  return await portalRequestVoid(
    generatePath(pathPattern, {
      libraryId: libraryId,
      userId: userId,
    }),
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(value),
    },
    {
      basePath: LIBRARIES_API_BASE_PATH,
    },
  )
}

export function useAddLibraryMembers(): [AddLibraryMembers, IsLoading, IsSuccess, IsError] {
  const client = useQueryClient()
  const invalidateActivityHistory = useInvalidateLibraryActivityHistory()
  const showNotification = useShowSuccessNotification()
  const showErrorNotification = useShowErrorNotification()

  const { mutate, isLoading, isSuccess, isError } = useMutation<void, Error, AddLibraryMembersData>({
    mutationFn: ({ libraryId, emails, roleIds }) =>
      portalRequestVoid(
        `/libraries/${encodeURIComponent(libraryId)}/members`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ emails, roleIds }),
        },
        { basePath: LIBRARIES_API_BASE_PATH },
      ),
    onSuccess: () => {
      showNotification({ message: 'Library members have been added' })
    },
    onError: error => {
      if (!(error instanceof HttpError)) {
        showErrorNotification({ message: error?.message })
      }
    },
    onSettled: (_, __, { libraryId }) =>
      Promise.all([
        client.invalidateQueries({
          queryKey: [LIBRARY_MEMBERS_QUERY_KEY, libraryId],
          refetchType: 'all',
        }),
        invalidateActivityHistory(libraryId),
      ]),
  })

  return [
    mutate,
    isLoading,
    isSuccess,
    isError,
  ]
}
