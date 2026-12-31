import HelpOutlineIcon from '@mui/icons-material/HelpOutline'
import { Alert, Box, IconButton } from '@mui/material'
import { type FC, memo, useCallback, useMemo, useState } from 'react'

import { BodyCard } from '@netcracker/qubership-apihub-ui-shared/components/BodyCard'
import { ButtonWithHint } from '@netcracker/qubership-apihub-ui-shared/components/Buttons/ButtonWithHint'
import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { SearchBar } from '@netcracker/qubership-apihub-ui-shared/components/SearchBar'
import { AddUserDialog } from '@netcracker/qubership-apihub-ui-shared/components/Users/AddUserDialog'
import { USER_ACCESS_MANAGEMENT_PERMISSION } from '@netcracker/qubership-apihub-ui-shared/entities/package-permissions'
import { usePermissions } from '@netcracker/qubership-apihub-ui-shared/hooks/user-roles/usePermissions'
import { useRoles } from '@netcracker/qubership-apihub-ui-shared/hooks/user-roles/useRoles'
import { AddIcon } from '@netcracker/qubership-apihub-ui-shared/icons/AddIcon'
import type { Role } from '@netcracker/qubership-apihub-ui-shared/types/roles'
import type { User } from '@netcracker/qubership-apihub-ui-shared/types/user'

import { useEventBus } from '@portal/routes/EventBusProvider'
import {
  useShowErrorNotification,
  useShowInfoNotification,
  useShowSuccessNotification,
} from '@portal/routes/root/BasePage/Notification'
import {
  ADD_CHANGE_ROLE_ACTION,
  type ChangeRoleAction,
  type PackageMember,
  REMOVE_CHANGE_ROLE_ACTION,
} from '@portal/routes/root/PortalPage/PackageSettingsPage/package-settings'
import { UserAccessControlTable } from '@portal/routes/root/PortalPage/PackageSettingsPage/UserPackageAccessControlSettingsTab/UserAccessControlTable'
import { UserRolesDialog } from '@portal/routes/root/PortalPage/PackageSettingsPage/UserPackageAccessControlSettingsTab/UserRolesDialog'
import { useUsers } from '@portal/routes/root/useUsers'
import type { LibrarySettingsTabProps } from '../library-settings'
import { useAvailableLibraryRoles } from './useAvailableLibraryRoles'
import {
  useAddLibraryMembers,
  useChangeLibraryMemberRole,
  useDeleteLibraryMember,
  useLibraryMembers,
} from './useLibraryMembers'

export const UserLibraryAccessControlSettingsTab: FC<LibrarySettingsTabProps> = memo<LibrarySettingsTabProps>(
  ({ library }) => {
    const { showAddUserDialog, showUserRolesDialog } = useEventBus()

    const hasUserAccessManagementPermission = useMemo(
      () => !!library.permissions?.includes(USER_ACCESS_MANAGEMENT_PERMISSION),
      [library],
    )

    const [searchValue, setSearchValue] = useState('')
    const onChangeSearchValue = useCallback((value: string) => {
      setSearchValue(value)
    }, [])

    const [availableRoles, isAvailableRolesLoading, availableRolesError] = useAvailableLibraryRoles(
      library.libraryId,
      hasUserAccessManagementPermission,
    )
    const [members, isMembersLoading, membersError] = useLibraryMembers(
      library.libraryId,
      hasUserAccessManagementPermission,
    )

    const { data: roles, isLoading: isRolesLoading, error: rolesError } = useRoles(hasUserAccessManagementPermission)
    const [permissions, isPermissionsLoading, permissionsError] = usePermissions(hasUserAccessManagementPermission)
    const isLoading = useMemo(
      () => isMembersLoading || isAvailableRolesLoading || isRolesLoading,
      [isMembersLoading, isAvailableRolesLoading, isRolesLoading],
    )
    const error = membersError ?? availableRolesError ?? rolesError ?? permissionsError

    const [usersSearch, setUsersSearch] = useState('')
    const [usersData, isUsersLoading] = useUsers({
      searchValue: usersSearch,
      enabled: hasUserAccessManagementPermission,
    })
    const handleSetUserSearch = useCallback((search: string) => {
      setUsersSearch(search)
    }, [])

    const [addLibraryMembers] = useAddLibraryMembers()
    const [deleteLibraryMember, isDeletingLibraryMember] = useDeleteLibraryMember()
    const [changeLibraryMemberRole] = useChangeLibraryMemberRole()
    const showSuccess = useShowSuccessNotification()
    const showInfo = useShowInfoNotification()
    const showError = useShowErrorNotification()
    const { libraryId } = library
    const handleDeleteMember = useCallback(async (member: PackageMember) => {
      try {
        await deleteLibraryMember({ libraryId: libraryId, userId: member.user.id })
        showSuccess({ message: `Library member ${member.user.name ?? ''} has been deleted` })
      } catch (error) {
        showError({ message: error instanceof Error ? error.message : 'Unable to delete the library member' })
      }
    }, [deleteLibraryMember, libraryId, showError, showSuccess])
    const handleChangeRole = useCallback(async (member: PackageMember, role: Role, action: ChangeRoleAction) => {
      const change = { libraryId: libraryId, userId: member.user.id, roleId: role.key, action: action }
      try {
        await changeLibraryMemberRole(change)
      } catch (error) {
        showError({ message: error instanceof Error ? error.message : 'Unable to change the library member role' })
        return
      }

      let undoStarted = false
      showInfo({
        message: 'The change has been saved',
        button: {
          title: 'Undo',
          onClick: async () => {
            if (undoStarted) {
              return
            }
            undoStarted = true
            try {
              await changeLibraryMemberRole({
                ...change,
                action: action === ADD_CHANGE_ROLE_ACTION ? REMOVE_CHANGE_ROLE_ACTION : ADD_CHANGE_ROLE_ACTION,
              })
            } catch (error) {
              undoStarted = false
              showError({ message: error instanceof Error ? error.message : 'Unable to undo the role change' })
            }
          },
        },
      })
    }, [changeLibraryMemberRole, libraryId, showError, showInfo])
    const handleAddLibraryMembers = useCallback(async (users: User[], roles: Role[]) => {
      const emails = users.map(user => user.email?.trim()).filter((email): email is string => Boolean(email))
      if (users.length > 0 && !emails.length) {
        showError({ message: 'Selected users must have an email address' })
        return
      }
      if (!users.length || !roles.length) {
        return
      }
      try {
        await addLibraryMembers({ libraryId: libraryId, emails: emails, roleIds: roles.map(role => role.key) })
        showSuccess({ message: 'Library members have been added' })
      } catch (error) {
        showError({ message: error instanceof Error ? error.message : 'Unable to add library members' })
      }
    }, [addLibraryMembers, libraryId, showError, showSuccess])

    const canAddMember = hasUserAccessManagementPermission &&
      availableRoles.length > 0
    const addMemberHint = 'You do not have an assignable role in the library'

    return (
      <Box height="100%" data-testid="UserLibraryAccessControlSettingsTab">
        <BodyCard
          header={
            <Box display="flex" alignItems="center">
              Access Control
              <IconButton
                onClick={showUserRolesDialog}
                disabled={!hasUserAccessManagementPermission}
                aria-label="View roles"
                data-testid="AcHelpButton"
              >
                <HelpOutlineIcon fontSize="small" color="action" />
              </IconButton>
            </Box>
          }
          action={
            <Box sx={{ display: 'flex', mb: 2, gap: 2, order: 1 }}>
              <ButtonWithHint
                variant="contained"
                disabled={!canAddMember}
                disableHint={canAddMember}
                hint={addMemberHint}
                startIcon={<AddIcon />}
                title="Add User"
                onClick={showAddUserDialog}
                data-testid="AddUserButton"
              />
              <Box sx={{ flex: 1, maxWidth: 240 }}>
                <SearchBar
                  placeholder="Search"
                  onValueChange={onChangeSearchValue}
                  disabled={!hasUserAccessManagementPermission}
                  data-testid="SearchUser"
                />
              </Box>
            </Box>
          }
          body={
            <>
              {error && <Alert severity="error">{error.message}</Alert>}
              {isLoading
                ? <LoadingIndicator />
                : (
                  <Box sx={{ mt: 1, mb: 2, overflow: 'hidden', height: '100%' }}>
                    <UserAccessControlTable
                      onDeleteMember={handleDeleteMember}
                      onChangeRole={handleChangeRole}
                      isDeletingMember={isDeletingLibraryMember}
                      roles={roles}
                      availablePackageRoles={availableRoles}
                      packageMembers={members}
                      hasUserAccessManagementPermission={hasUserAccessManagementPermission}
                      isLoading={isLoading}
                      searchValue={searchValue}
                      resourceName="library"
                    />
                  </Box>
                )}
            </>
          }
        />
        {hasUserAccessManagementPermission && (
          <>
            <AddUserDialog
              users={usersData?.users}
              roles={availableRoles}
              onConfirm={handleAddLibraryMembers}
              setUserSearch={handleSetUserSearch}
              isUsersLoading={isUsersLoading}
            />
            <UserRolesDialog
              permissions={permissions}
              roles={roles}
              isLoading={isRolesLoading || isPermissionsLoading}
            />
          </>
        )}
      </Box>
    )
  },
)
UserLibraryAccessControlSettingsTab.displayName = 'UserLibraryAccessControlSettingsTab'
