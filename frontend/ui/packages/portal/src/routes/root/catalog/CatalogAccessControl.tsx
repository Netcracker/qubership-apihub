import HelpOutlineIcon from '@mui/icons-material/HelpOutline'
import { Alert, Box, IconButton, styled } from '@mui/material'
import { type FC, memo, useCallback, useState } from 'react'

import { BodyCard } from '@netcracker/qubership-apihub-ui-shared/components/BodyCard'
import { ButtonWithHint } from '@netcracker/qubership-apihub-ui-shared/components/Buttons/ButtonWithHint'
import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { SearchBar } from '@netcracker/qubership-apihub-ui-shared/components/SearchBar'
import type { TestableProps } from '@netcracker/qubership-apihub-ui-shared/components/Testable'
import { AddUserDialog } from '@netcracker/qubership-apihub-ui-shared/components/Users/AddUserDialog'
import {
  type PackagePermissions,
  USER_ACCESS_MANAGEMENT_PERMISSION,
} from '@netcracker/qubership-apihub-ui-shared/entities/package-permissions'
import { usePermissions } from '@netcracker/qubership-apihub-ui-shared/hooks/user-roles/usePermissions'
import { useRoles } from '@netcracker/qubership-apihub-ui-shared/hooks/user-roles/useRoles'
import { AddIcon } from '@netcracker/qubership-apihub-ui-shared/icons/AddIcon'
import type { Role } from '@netcracker/qubership-apihub-ui-shared/types/roles'
import type { User } from '@netcracker/qubership-apihub-ui-shared/types/user'

import type { CatalogItemKind } from '@portal/entities/libraries'
import { useEventBus } from '@portal/routes/EventBusProvider'
import type {
  ChangeRoleAction,
  PackageMember,
} from '@portal/routes/root/PortalPage/PackageSettingsPage/package-settings'
import { UserAccessControlTable } from '@portal/routes/root/PortalPage/PackageSettingsPage/UserPackageAccessControlSettingsTab/UserAccessControlTable'
import { UserRolesDialog } from '@portal/routes/root/PortalPage/PackageSettingsPage/UserPackageAccessControlSettingsTab/UserRolesDialog'
import { useUsers } from '@portal/routes/root/useUsers'
import {
  useAddCatalogMembers,
  useCatalogMembers,
  useChangeCatalogMemberRole,
  useDeleteCatalogMember,
} from './useCatalogMembers'
import { useCatalogRoles } from './useCatalogRoles'

type Props =
  & { catalogItemId: string; permissions: PackagePermissions | undefined; kind: CatalogItemKind }
  & TestableProps
export const CatalogAccessControl: FC<Props> = memo<Props>(
  ({ catalogItemId, permissions: itemPermissions, kind, 'data-testid': testId }) => {
    const resourceName = kind === 'dashboard' ? 'Library Dashboard' : 'library'
    const { showAddUserDialog, showUserRolesDialog } = useEventBus()

    const hasUserAccessManagementPermission = !!itemPermissions?.includes(USER_ACCESS_MANAGEMENT_PERMISSION)

    const [searchValue, setSearchValue] = useState('')

    const [availableRoles, isAvailableRolesLoading, availableRolesError] = useCatalogRoles(
      catalogItemId,
      hasUserAccessManagementPermission,
    )
    const [members, isMembersLoading, membersError] = useCatalogMembers(
      catalogItemId,
      hasUserAccessManagementPermission,
    )

    const { data: roles, isLoading: isRolesLoading, error: rolesError } = useRoles(hasUserAccessManagementPermission)
    const [permissions, isPermissionsLoading, permissionsError] = usePermissions(hasUserAccessManagementPermission)
    const isLoading = isMembersLoading || isAvailableRolesLoading || isRolesLoading
    const error = membersError ?? availableRolesError ?? rolesError ?? permissionsError

    const [usersSearch, setUsersSearch] = useState('')
    const [usersData, isUsersLoading] = useUsers({
      searchValue: usersSearch,
      enabled: hasUserAccessManagementPermission,
    })

    const [addCatalogMembers] = useAddCatalogMembers()
    const [deleteCatalogMember, isDeletingCatalogMember] = useDeleteCatalogMember()
    const [changeCatalogMemberRole] = useChangeCatalogMemberRole()
    const handleDeleteMember = useCallback((member: PackageMember) => {
      deleteCatalogMember({
        catalogItemId: catalogItemId,
        userId: member.user.id,
        userName: member.user.name ?? '',
      })
    }, [deleteCatalogMember, catalogItemId])
    const handleChangeRole = useCallback((member: PackageMember, role: Role, action: ChangeRoleAction) => {
      changeCatalogMemberRole({
        catalogItemId: catalogItemId,
        userId: member.user.id,
        roleId: role.key,
        action: action,
      })
    }, [changeCatalogMemberRole, catalogItemId])
    const handleAddCatalogMembers = useCallback((users: User[], roles: Role[]) => {
      const emails = users.map(user => user.email?.trim()).filter((email): email is string => Boolean(email))
      if (!emails.length || !roles.length) {
        return
      }
      addCatalogMembers({
        catalogItemId: catalogItemId,
        emails: emails,
        roleIds: roles.map(role => role.key),
      })
    }, [addCatalogMembers, catalogItemId])

    const canAddMember = hasUserAccessManagementPermission &&
      availableRoles.length > 0
    const addMemberHint = `You do not have an assignable role in the ${resourceName}`

    return (
      <Box height="100%" data-testid={testId}>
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
            <Actions>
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
              <SearchField>
                <SearchBar
                  placeholder="Search"
                  onValueChange={setSearchValue}
                  disabled={!hasUserAccessManagementPermission}
                  data-testid="SearchUser"
                />
              </SearchField>
            </Actions>
          }
          body={
            <>
              {error && <Alert severity="error">{error.message}</Alert>}
              {isLoading
                ? <LoadingIndicator />
                : (
                  <TableBodyArea>
                    <UserAccessControlTable
                      onDeleteMember={handleDeleteMember}
                      onChangeRole={handleChangeRole}
                      isDeletingMember={isDeletingCatalogMember}
                      roles={roles}
                      availablePackageRoles={availableRoles}
                      packageMembers={members}
                      hasUserAccessManagementPermission={hasUserAccessManagementPermission}
                      isLoading={isLoading}
                      searchValue={searchValue}
                      resourceName={resourceName}
                    />
                  </TableBodyArea>
                )}
            </>
          }
        />
        {hasUserAccessManagementPermission && (
          <>
            <AddUserDialog
              users={usersData?.users}
              roles={availableRoles}
              onConfirm={handleAddCatalogMembers}
              setUserSearch={setUsersSearch}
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
CatalogAccessControl.displayName = 'CatalogAccessControl'
const Actions = styled(Box)(({ theme }) => ({
  display: 'flex',
  marginBottom: theme.spacing(2),
  gap: theme.spacing(2),
  order: 1,
}))
const SearchField = styled(Box)(({ theme }) => ({ flex: 1, maxWidth: theme.spacing(30) }))
const TableBodyArea = styled(Box)(({ theme }) => ({
  margin: theme.spacing(1, 0, 2),
  overflow: 'hidden',
  height: '100%',
}))
