// Main tabs

import { SPECIAL_VERSION_KEY } from '@netcracker/qubership-apihub-ui-shared/entities/versions'

export const FAVORITE_PAGE = 'favorite'
export const SHARED_PAGE = 'shared'
export const WORKSPACES_PAGE = 'workspaces'
export const PRIVATE_PAGE = 'private'
export const GROUPS_PAGE = 'groups'
export const WORKSPACES_PAGE_PATH_PATTERN = '/portal/workspaces/:workspaceId'
export const GROUPS_PAGE_PATH_PATTERN = '/portal/groups/:groupId'
export const PACKAGE_PAGE_PATH_PATTERN = '/portal/packages/:packageId'
export const LIBRARY_DASHBOARD_PATH_PATTERN = '/portal/library-dashboards/:dashboardId'
export const LIBRARY_DASHBOARD_CONFIGURE_PATTERN = 'configure'
export const LIBRARY_DASHBOARD_ACTIVITY_PATTERN = 'activity'
export const LIBRARY_DASHBOARD_REVISIONS_PATTERN = 'versions'
export const LIBRARY_DASHBOARD_CLASS_PATTERN = 'classes/:classId'
export const LIBRARY_DASHBOARD_CLASS_CHANGES_PATTERN = `${LIBRARY_DASHBOARD_CLASS_PATTERN}/changes`
export const LIBRARY_DASHBOARD_SETTINGS_PATTERN = 'settings'
export const LIBRARY_DASHBOARD_VERSION_PATTERN = 'versions/:versionId'
export const LIBRARY_PAGE_PATH_PATTERN = '/portal/libraries/:libraryId'
export const LIBRARY_SETTINGS_PAGE_PATH_PATTERN = `${LIBRARY_PAGE_PATH_PATTERN}/settings/`
export const LIBRARY_VERSION_PAGE_PATH_PATTERN = `${LIBRARY_PAGE_PATH_PATTERN}/versions/:versionId`
export const LIBRARY_JAVA_CLASS_PAGE_PATH_PATTERN = `${LIBRARY_VERSION_PAGE_PATH_PATTERN}/classes/:className`

// Package tabs
export const OVERVIEW_PAGE = 'overview'
export const API_CHANGES_PAGE = 'changes'
export const CONTRACTS_PAGE = 'operations'
export const DEPRECATED_PAGE = 'deprecated'
export const API_QUALITY_PAGE = 'api-quality'
export const DOCUMENTS_PAGE = 'documents'
export const VERSION_PAGE_PATH_PATTERN = '/portal/packages/:packageId/:versionId/'
export const OVERVIEW_PATH_PATTERN = `/portal/packages/:packageId/:versionId/${OVERVIEW_PAGE}/`
export const API_CHANGES_PAGE_PATH_PATTERN = `/portal/packages/:packageId/:versionId/${API_CHANGES_PAGE}/:apiType/`
export const CONTRACTS_PAGE_PATH_PATTERN = `/portal/packages/:packageId/:versionId/${CONTRACTS_PAGE}/:apiType/`
export const OPERATION_PAGE_PATH_PATTERN = `/portal/packages/:packageId/:versionId/${CONTRACTS_PAGE}/:apiType/:operationId`
export const DEPRECATED_PAGE_PATH_PATTERN = `/portal/packages/:packageId/:versionId/${DEPRECATED_PAGE}/:apiType`
export const API_QUALITY_PAGE_PATH_PATTERN = `/portal/packages/:packageId/:versionId/${API_QUALITY_PAGE}/:apiType`
export const DOCUMENTS_PAGE_PATH_PATTERN = `/portal/packages/:packageId/:versionId/${DOCUMENTS_PAGE}/:documentId`

export const CONFIGURATION_PAGE = 'edit'

// Overview tabs
// Overview tabs have not self path patterns because they have not specific parameters
export const SUMMARY_PAGE = 'summary'
export const PACKAGES_PAGE = 'packages'
export const REVISION_HISTORY_PAGE = 'revision-history'
export const OPERATION_GROUPS_PAGE = 'groups'
export const ACTIVITY_HISTORY_PAGE = 'activity-history'

// Service tabs
export const PACKAGE_SETTINGS_PAGE = 'settings'
export const SETTINGS_PAGE = 'settings'
export const PACKAGE_SETTINGS_PAGE_PATH_PATTERN = `/portal/packages/:packageId/${SPECIAL_VERSION_KEY}/${PACKAGE_SETTINGS_PAGE}/`
export const SETTINGS_PAGE_PATH_PATTERN = `/portal/${SETTINGS_PAGE}/`

// Profile
export const PROFILE_PAGE = 'profile'
export const PROFILE_PAGE_PATH_PATTERN = `/portal/${PROFILE_PAGE}/`

// Package settings tabs
// Package settings tabs have not self path patterns because they have not specific parameters
export const GENERAL_PAGE = 'general'
export const API_SPECIFIC_CONFIGURATION_PAGE = 'configuration'
export const EXPORT_SETTINGS_PAGE = 'export'
export const VERSIONS_PAGE = 'versions'
export const ACCESS_TOKENS_PAGE = 'tokens'
export const USER_ACCESS_CONTROLS_PAGE = 'members'

// Portal settings tabs
// Portal settings tabs have not self path patterns because they have not specific parameters
export const USER_ROLES_PAGE = 'roles'
export const ROLES_HIERARCHY_PAGE = 'hierarchy'
export const SYSTEM_ADMINISTRATORS_PAGE = 'sysadms'
export const SYSTEM_TOKENS_PAGE = 'tokens'
export const RULESET_MANAGEMENT_PAGE = 'rulesets'

// Profile page tabs
export const PERSONAL_ACCESS_TOKENS_PAGE = 'personal-access-tokens'

// Edit package page
export const CONFIGURE_DASHBOARD_PAGE = 'edit'
export const CONFIGURE_DASHBOARD_PAGE_PATH_PATTERN = `/portal/packages/:packageId/:versionId/${CONFIGURE_DASHBOARD_PAGE}`

export const PREVIEW_PAGE = 'preview'
export const PREVIEW_PAGE_PATH_PATTERN = `/portal/packages/:packageId/:versionId/${DOCUMENTS_PAGE}/:documentId/${PREVIEW_PAGE}`
export const COMPARE_PAGE = 'compare'
export const VERSION_COMPARE_PAGE_PATH_PATTERN = `/portal/packages/:packageId/:versionId/${COMPARE_PAGE}`
export const OPERATION_COMPARE_PAGE_PATH_PATTERN = `/portal/packages/:packageId/:versionId/${COMPARE_PAGE}/:apiType/:operationId`
export const GROUPS_COMPARE_PAGE_PATH_PATTERN = `/portal/packages/:packageId/:versionId/${OPERATION_GROUPS_PAGE}/:groupId/${COMPARE_PAGE}`
export const GROUPS_OPERATIONS_COMPARE_PAGE_PATH_PATTERN = `/portal/packages/:packageId/:versionId/${OPERATION_GROUPS_PAGE}/:groupId/${COMPARE_PAGE}/:apiType/:operationId`

// Expand/Collapse Sidebar Button
export const TOGGLE_SIDEBAR_BUTTON = 'toggle-sidebar'

// Path params
export const VERSION_ID = 'versionId'

export type MainPageRoute =
  | typeof FAVORITE_PAGE
  | typeof SHARED_PAGE
  | typeof WORKSPACES_PAGE
  | typeof PRIVATE_PAGE
  | typeof GROUPS_PAGE

export type VersionPageRoute =
  | typeof OVERVIEW_PAGE
  | typeof CONTRACTS_PAGE
  | typeof API_CHANGES_PAGE
  | typeof DEPRECATED_PAGE
  | typeof API_QUALITY_PAGE
  | typeof DOCUMENTS_PAGE

export type PackageVersionPageRoute =
  | typeof CONFIGURATION_PAGE

export type OverviewPageRoute =
  | typeof SUMMARY_PAGE
  | typeof PACKAGES_PAGE
  | typeof OPERATION_GROUPS_PAGE
  | typeof REVISION_HISTORY_PAGE
  | typeof ACTIVITY_HISTORY_PAGE

export const SUMMARY_ROUTE = `${OVERVIEW_PAGE}/${SUMMARY_PAGE}`

export type PackageSettingsPageRoute =
  | typeof GENERAL_PAGE
  | typeof API_SPECIFIC_CONFIGURATION_PAGE
  | typeof EXPORT_SETTINGS_PAGE
  | typeof VERSIONS_PAGE
  | typeof ACCESS_TOKENS_PAGE
  | typeof USER_ACCESS_CONTROLS_PAGE

export type SettingsPageRoute =
  | typeof USER_ROLES_PAGE
  | typeof ROLES_HIERARCHY_PAGE
  | typeof SYSTEM_ADMINISTRATORS_PAGE
  | typeof SYSTEM_TOKENS_PAGE
  | typeof RULESET_MANAGEMENT_PAGE

export type ProfilePageRoute =
  | typeof PERSONAL_ACCESS_TOKENS_PAGE

export const PORTAL_PATH_PATTERNS: string[] = [
  WORKSPACES_PAGE_PATH_PATTERN,
  GROUPS_PAGE_PATH_PATTERN,
  PACKAGE_PAGE_PATH_PATTERN,
  OVERVIEW_PATH_PATTERN,
  VERSION_PAGE_PATH_PATTERN,
  CONTRACTS_PAGE_PATH_PATTERN,
  OPERATION_PAGE_PATH_PATTERN,
  API_CHANGES_PAGE_PATH_PATTERN,
  DEPRECATED_PAGE_PATH_PATTERN,
  DOCUMENTS_PAGE_PATH_PATTERN,
  PACKAGE_SETTINGS_PAGE_PATH_PATTERN,
  SETTINGS_PAGE_PATH_PATTERN,
  CONFIGURE_DASHBOARD_PAGE_PATH_PATTERN,
  VERSION_COMPARE_PAGE_PATH_PATTERN,
  PREVIEW_PAGE_PATH_PATTERN,
  OPERATION_COMPARE_PAGE_PATH_PATTERN,
  GROUPS_COMPARE_PAGE_PATH_PATTERN,
  GROUPS_OPERATIONS_COMPARE_PAGE_PATH_PATTERN,
]
