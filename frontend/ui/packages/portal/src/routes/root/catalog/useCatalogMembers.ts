import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import type { IsError, IsLoading, IsSuccess } from '@netcracker/qubership-apihub-ui-shared/utils/aliases'
import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import {
  useShowErrorNotification,
  useShowInfoNotification,
  useShowSuccessNotification,
} from '@portal/routes/root/BasePage/Notification'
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
import { useInvalidateCatalogActivity } from './useCatalogActivity'

export const CATALOG_MEMBERS_QUERY_KEY = 'library-members-query-key'

const EMPTY_MEMBERS: PackageMembers = []

type DeleteCatalogMember = (data: DeleteCatalogMemberData) => void
type ChangeCatalogMemberRole = (data: ChangeCatalogMemberRoleData) => void
type AddCatalogMembers = (data: AddCatalogMembersData) => void

type DeleteCatalogMemberData = {
  catalogItemId: Key
  userId: Key
  userName: string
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
    queryKey: [CATALOG_MEMBERS_QUERY_KEY, catalogItemId],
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
    },
    signal,
  )
}

export function useDeleteCatalogMember(): [DeleteCatalogMember, IsLoading] {
  const client = useQueryClient()
  const invalidateActivityHistory = useInvalidateCatalogActivity()
  const showNotification = useShowSuccessNotification()
  const showErrorNotification = useShowErrorNotification()

  const { mutate, isLoading } = useMutation<void, Error, DeleteCatalogMemberData>({
    mutationFn: ({ catalogItemId, userId }) => deleteCatalogMember(catalogItemId, userId),
    onSuccess: (_, { catalogItemId, userName }) => {
      showNotification({ message: `Member ${userName} has been deleted` })
      return Promise.all([
        client.invalidateQueries({
          queryKey: [CATALOG_MEMBERS_QUERY_KEY, catalogItemId],
          refetchType: 'all',
        }),
        invalidateActivityHistory(catalogItemId),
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
    },
  )
}

export function useChangeCatalogMemberRole(): [ChangeCatalogMemberRole, IsLoading, IsSuccess] {
  const client = useQueryClient()
  const invalidateActivityHistory = useInvalidateCatalogActivity()
  const showInfoNotification = useShowInfoNotification()
  const showErrorNotification = useShowErrorNotification()

  const { mutate, isLoading, isSuccess } = useMutation<void, Error, ChangeCatalogMemberRoleData>({
    mutationFn: ({ catalogItemId, userId, roleId, action }) =>
      changeCatalogMemberRole(catalogItemId, userId, {
        roleId: roleId,
        action: action,
      }),
    onSuccess: async (_, { catalogItemId, userId, roleId, action }) => {
      const oppositeAction = action === ADD_CHANGE_ROLE_ACTION ? REMOVE_CHANGE_ROLE_ACTION : ADD_CHANGE_ROLE_ACTION
      showInfoNotification({
        message: 'The change has been saved',
        button: {
          title: 'Undo',
          onClick: async () => {
            try {
              await changeCatalogMemberRole(catalogItemId, userId, {
                roleId: roleId,
                action: oppositeAction,
              })
              await Promise.all([
                client.invalidateQueries({
                  queryKey: [CATALOG_MEMBERS_QUERY_KEY, catalogItemId],
                  refetchType: 'all',
                }),
                invalidateActivityHistory(catalogItemId),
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
          queryKey: [CATALOG_MEMBERS_QUERY_KEY, catalogItemId],
          refetchType: 'all',
        }),
        invalidateActivityHistory(catalogItemId),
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
    },
  )
}

export function useAddCatalogMembers(): [AddCatalogMembers, IsLoading, IsSuccess, IsError] {
  const client = useQueryClient()
  const invalidateActivityHistory = useInvalidateCatalogActivity()
  const showNotification = useShowSuccessNotification()
  const showErrorNotification = useShowErrorNotification()

  const { mutate, isLoading, isSuccess, isError } = useMutation<void, Error, AddCatalogMembersData>({
    mutationFn: ({ catalogItemId, emails, roleIds }) =>
      portalRequestVoid(
        catalogMembersPath(catalogItemId),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ emails, roleIds }),
        },
        { basePath: LIBRARIES_API_BASE_PATH },
      ),
    onSuccess: () => {
      showNotification({ message: 'Members have been added' })
    },
    onError: error => {
      if (!(error instanceof HttpError)) {
        showErrorNotification({ message: error?.message })
      }
    },
    onSettled: (_, __, { catalogItemId }) =>
      Promise.all([
        client.invalidateQueries({
          queryKey: [CATALOG_MEMBERS_QUERY_KEY, catalogItemId],
          refetchType: 'all',
        }),
        invalidateActivityHistory(catalogItemId),
      ]),
  })

  return [
    mutate,
    isLoading,
    isSuccess,
    isError,
  ]
}

function catalogMembersPath(catalogItemId: Key, userId?: Key): string {
  const path = `/catalog/${encodeURIComponent(catalogItemId)}/members`
  return userId === undefined ? path : `${path}/${encodeURIComponent(userId)}`
}
