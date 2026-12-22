package exception

const IncorrectParamType = "5"
const IncorrectParamTypeMsg = "$param parameter should be $type"

const InvalidURLEscape = "6"
const InvalidURLEscapeMsg = "Failed to unescape parameter $param"

const InvalidParameter = "7"
const InvalidParameterMsg = "Failed to read parameter $param"

const EmptyParameter = "8"
const EmptyParameterMsg = "Parameter $param should not be empty"

const InvalidParameterValue = "9"
const InvalidParameterValueMsg = "Value '$value' is not allowed for parameter $param"
const InvalidParameterValueLengthMsg = "Parameter $param with value $value exceeds maximum allowed length: $maxLen"
const InvalidItemsNumberMsg = "Too many items in parameter $param, allowed max number is $maxItems"
const InvalidLimitMsg = "Value '$value' is not allowed for parameter limit. Allowed values are in range 1:$maxLimit"
const MigrationPackageScopeNotFoundMsg = "No active packages or dashboards match migration scope '$value'"
const MigrationPackageScopeInvalidMsg = "Invalid migration scope '$value'. Use an exact package ID, or append '.*' to a workspace or group ID"

const BadRequestBody = "10"
const BadRequestBodyMsg = "Failed to decode body"

const RequiredParamsMissing = "15"
const RequiredParamsMissingMsg = "Required parameters are missing: $params"

const GroupNotFound = "10"
const GroupNotFoundMsg = "Group with id = $id not found"

const AliasAlreadyTaken = "11"
const AliasAlreadyTakenMsg = "Alias $alias is already taken"

const ParentGroupNotFound = "12"
const ParentGroupNotFoundMsg = "Parent group with id = $parentId not found"

const IncorrectDepthForRootGroups = "13"
const IncorrectDepthForRootGroupsMsg = "You can't use depth $depth to search root groups. Allowed values: 0, 1"

const ProjectNotFound = "20"
const ProjectNotFoundMsg = "Project with projectId = $projectId not found"

const ProjectAliasAlreadyExists = "21"
const ProjectAliasAlreadyExistsMsg = "Project with alias = $alias already exists"

const PackageNotFound = "22"
const PackageNotFoundMsg = "Package with packageId = $packageId not found"

const PackageParentIsMissing = "23"
const PackageParentIsMissingMsg = "PackageId cannot be empty for package with kind 'group' or 'package'"

const IncorrectPackageKind = "24"
const IncorrectPackageKindMsg = "Kind '$kind' is not allowed for package"

// IncorrectPackageParentKindMsg uses IncorrectPackageKind for an invalid parent kind.
const IncorrectPackageParentKindMsg = "Parent '$parentId' has kind '$kind'. Parent kind must be 'workspace' or 'group'"

const BranchDraftNotFound = "30"
const BranchDraftNotFoundMsg = "Draft for project with id $projectId and branch $branch doesn't exist"

const ConfigNotFound = "31"
const ConfigNotFoundMsg = "Config for project with id $projectId and branch $branch doesn't exist"

const InvalidApihubConfig = "33"
const InvalidApihubConfigMsg = "Failed to parse apihub config file"

const NoFilesSent = "35"
const NoFilesSentMsg = "Request has no files in it"

const BranchNotFound = "36"
const BranchNotFoundMsg = "Branch $branch doesn't exist for project $projectId"

const BranchAlreadyExists = "37"
const BranchAlreadyExistsMsg = "Branch $branch already exists for project $projectId"

const ContentIdNotFound = "40"
const ContentIdNotFoundMsg = "Content with id $contentId not found in branch $branch for project $projectId"

const ContentSlugNotFound = "41"
const ContentSlugNotFoundMsg = "Content with slug $contentSlug not found"

const NoContentToDelete = "42"
const NoContentToDeleteMsg = "No content found to delete. Path: $contentId in branch $branch for project $projectId"

const FileNotFound = "43"
const FileNotFoundMsg = "File for path $fileId not found in branch $branch of project $projectGitId"

const DraftFileNotFound = "48"
const DraftFileNotFoundMsg = "File $fileId doesn't exist in draft for project $projectId and branch $branchName"

const FileIdIsTaken = "44"
const FileIdIsTakenMsg = "File with id $fileId already exists"

const IncorrectFilePath = "45"
const IncorrectFilePathMsg = "File path is incorrect: '$path'"

const IncorrectFileName = "46"
const IncorrectFileNameMsg = "File name is incorrect: '$name'"

const FileByRefNotFound = "47"
const FileByRefNotFoundMsg = "File for path $fileId not found by reference $ref in project $projectGitId"

const PreviousPackageVersionNotRelease = "48"
const PreviousPackageVersionNotReleaseMsg = "Previous version $version for package $packageId is not in the 'release' status"

const PublishedPackageVersionNotFound = "49"
const PublishedPackageVersionNotFoundMsg = "Published version $version not found for package $packageId"

const PublishedVersionNotFound = "50"
const PublishedVersionNotFoundMsg = "Published version $version not found"

const InvalidPreviousVersion = "51"
const InvalidPreviousVersionMsg = "Previous version $version cannot be assigned as it creates a dependency cycle with current version for package $packageId"

const SharedIdIsIncorrect = "56"
const SharedIdIsIncorrectMsg = "Shared ID is incorrect: $sharedId"

const GeneratedSharedIdIsNotUnique = "57"
const GeneratedSharedIdIsNotUniqueMsg = "Generated shared ID is not unique"

const NoContentFoundForSharedId = "58"
const NoContentFoundForSharedIdMsg = "Content with SharedId $sharedId not found"

const InsufficientRightsToCommit = "60"
const InsufficientRightsToCommitMsg = "User doesn't have enough privileges to commit in $branch"

const NoTicketInCommit = "62"
const NoTicketInCommitMsg = "Ticket id is required in commit message"

const FileByBlobIdNotFound = "63"
const FileByBlobIdNotFoundMsg = "File content for blobId '$blobId' not found in project $projectGitId"

const UnknownIntegrationType = "80"
const UnknownIntegrationTypeMsg = "Unknown integration type: $type"

const UserIdNotFound = "81"
const UserIdNotFoundMsg = "User id not found in context"

const GitIntegrationConnectFailed = "82"
const GitIntegrationConnectFailedMsg = "Failed to connect to git (type $type) using new api key for user $user"

const ApiKeyNotFound = "83"
const ApiKeyNotFoundMsg = "Api key for user $user and integration $integration not found"

const PackageApiKeyNotFound = "91"
const PackageApiKeyNotFoundMsg = "Api key $apiKeyId for package $packageId not found"

const PackageApiKeyAlreadyRevoked = "92"
const PackageApiKeyAlreadyRevokedMsg = "Api key $apiKeyId for package $packageId is already revoked"

const ApiKeyNotFoundByKey = "94"
const ApiKeyNotFoundByKeyMsg = "Api key not found by provided key"

const ApiKeyHeaderIsEmpty = "96"
const ApiKeyHeaderIsEmptyMsg = "Header api-key is empty"

const ApiKeyNameDuplicate = "97"
const ApiKeyNameDuplicateMsg = "API key with name $name already exists"

const ApiKeyNotFoundById = "98"
const ApiKeyNotFoundByIdMsg = "Api key with id $apiKeyId not found"

const RepositoryIdNotFound = "93"
const RepositoryIdNotFoundMsg = "Repository $repositoryId not found"

const SharedFileIdNotFound = "95"
const SharedFileIdNotFoundMsg = "Shared File Id $sharedFileId is not found"

const ReferencedPackageNotFound = "84"
const ReferencedPackageNotFoundMsg = "Referenced package $package not found"

const ReferencedPackageVersionNotFound = "85"
const ReferencedPackageVersionNotFoundMsg = "Referenced package $package version $version not found"

const ParentGroupIdCantBeModified = "86"
const ParentGroupIdCantBeModifiedMsg = "Parent group id can't be modified"

const AliasCantBeModified = "87"
const AliasCantBeModifiedMsg = "Alias can't be modified"

const ParentIdCantBeModified = "88"
const ParentIdCantBeModifiedMsg = "Parent id can't be modified"

const ServiceNameCantBeModified = "89"
const ServiceNameCantBeModifiedMsg = "Service name can't be modified"

const UnsupportedDiffType = "90"
const UnsupportedDiffTypeMsg = "Type $type is not supported for diff service"

const NotFavored = "100"
const NotFavoredMsg = "$id is not favored by $user"

const AlreadyFavored = "101"
const AlreadyFavoredMsg = "$id is already favored by $user"

const UnsupportedSourceType = "300"
const UnsupportedSourceTypeMsg = "Source type $type is not supported"

const InvalidUrl = "400"
const InvalidUrlMsg = "The file is not available at the URL, authorization may be required. Try to download and upload file directly"

const UrlUnexpectedErr = "401"
const UrlUnexpectedErrMsg = "The file is not available at the URL. Try to download and upload file directly"

const AliasContainsForbiddenChars = "500"
const AliasContainsForbiddenCharsMsg = "Alias contains forbidden chars (not url-safe)"

const RefNotFound = "600"
const RefNotFoundMsg = "Ref $ref for project $projectId, version $version and branch $branch not found"

const RefAlreadyExists = "601"
const RefAlreadyExistsMsg = "Ref $ref for project $projectId, version $version and branch $branch already exists"

const UnsupportedStatus = "602"
const UnsupportedStatusMsg = "Type $status is not supported"

const IntegrationTokenRevoked = "700"
const IntegrationTokenRevokedMsg = "Token for integration $integration was revoked. Try to re-login to re-enable integration."

const GitlabDeadlineExceeded = "701"
const GitlabDeadlineExceededMsg = "Gitlab is currently unavailable. Please try again later."

const IntegrationTokenExpired = "702"
const IntegrationTokenExpiredMsg = "Token for integration $integration is expired.  Try to re-login to re-enable integration."

const IntegrationTokenUnexpectedlyExpired = "703"
const IntegrationTokenUnexpectedlyExpiredMsg = "Token unexpectedly expired. Token was successfully renewed. Please retry the request"

const IntegrationTokenAuthFailed = "704"
const IntegrationTokenAuthFailedMsg = "Failed to auth with existing token. Try to re-login to re-enable integration."

const ConnectionNotUpgraded = "800"
const ConnectionNotUpgradedMsg = "Failed to upgrade connection"

const UnsupportedActionWithFile = "901"
const UnsupportedActionWithFileMsg = "Unsupported action (action $code) with file $fileId"

const IncorrectMultipartFile = "1000"
const IncorrectMultipartFileMsg = "Unable to read Multipart file"

const ExternalRefFileMissing = "1001"
const ExternalRefFileMissingMsg = "Missing external ref file $file while resolving $rootFile"

const UnserializableFile = "1002"
const UnserializableFileMsg = "Unable to read file $fileId with type $fileType. ErrorBuilds: $error"

const UnexpectedFileType = "1003"
const UnexpectedFileTypeMsg = "Unexpected file type $type of file $fileId"

const ArrayAsRootError = "1005"
const ArrayAsRootErrorMsg = "File $fileId contains array as root object, it's not supported"

const ExternalRefPathMissing = "1010"
const ExternalRefPathMissingMsg = "Error while processing file '$rootFile': external ref path '$path' not found in ref file '$refFile'"

const GitCommitNotFoundForFile = "1020"
const GitCommitNotFoundForFileMsg = "Can't find latest git commit for file '$file'"

const GitBranchConfigContainDuplicateFiles = "1030"
const GitBranchConfigContainDuplicateFilesMsg = "Apihub config('$path') in git is incorrect, please fix it manually. Config contains duplicate file entries: $files"

const IncorrectRefsProvidedForPublish = "1040"
const IncorrectRefsProvidedForPublishMsg = "Incorrect refs provided for publish: $list"

const NotApplicableOperation = "1100"
const NotApplicableOperationMsg = "Operation '$operation' is not applicable for file with status '$status'"

const SharedContentUnavailable = "1200"
const SharedContentUnavailableMsg = "Content for sharedId $sharedId is no longer available because its version was deleted"

const UnableToGenerateInteractiveDoc = "1210"
const UnableToGenerateInteractiveDocMsg = "Unable to generate interactive documentation for $file since it's not a supported specification"

const UnableToSelectWsServer = "1220"
const UnableToSelectWsServerMsg = "Unable to select ws server"

const GroupDocGenerationUnsupported = "1230"
const GroupDocGenerationUnsupportedMsg = "Documentation generation for groups is not supported yet"

const ReleaseVersionDoesntMatchPattern = "1301"
const ReleaseVersionDoesntMatchPatternMsg = "Release version name '$version' doesn't match '$pattern' pattern"

const ServiceNameAlreadyTaken = "1400"
const ServiceNameAlreadyTakenMsg = "Service name $serviceName already taken by package $packageId"

const MigrationVersionIsTooLow = "1500"
const MigrationVersionIsTooLowMsg = "Current DB migration version $currentVersion is not high enough. This operation requires version $requiredVersion or higher"

const MigrationVersionIsDirty = "1501"
const MigrationVersionIsDirtyMsg = "Current DB migration version $currentVersion is dirty. Please fix the migration before running this operation"

const AgentConfigNotFound = "1600"
const AgentConfigNotFoundMsg = "Agent config for cloud $cloud and namespace $namespace not found"

const InvalidPackagedFile = "1601"
const InvalidPackagedFileMsg = "Package file '$file' has incorrect format: $error"

const InvalidPackageArchive = "1602"
const InvalidPackageArchiveMsg = "Failed to read package archive: $error"

const InvalidPackageArchivedFile = "1603"
const InvalidPackageArchivedFileMsg = "Failed to read $file from package archive: $error"

const PackageArchivedFileNotFound = "1604"
const PackageArchivedFileNotFoundMsg = "File '$file' not found in '$folder' folder in package archive"

const FileMissingFromSources = "1605"
const FileMissingFromSourcesMsg = "File '$fileId' not found in sources archive"

const DocumentMissingFromPackage = "1606"
const DocumentMissingFromPackageMsg = "File '$fileId' is present in build config but not found in documents list"

const ReferenceMissingFromPackage = "1607"
const ReferenceMissingFromPackageMsg = "Reference with refId='$refId', version='$version' is present in build config but not found in refs list"

const PackageForBuildConfigDiscrepancy = "1608"
const PackageForBuildConfigDiscrepancyMsg = "Package value doesn't match expected build config value for '$param' parameter: expected='$expected', actual='$actual'"

const FileDuplicate = "1609" //similar to 1030
const FileDuplicateMsg = "Files with fileIds '$fileIds' have multiple occurrences in '$configName'"

const FileMissing = "1610"
const FileMissingMsg = "Files with fileIds '$fileIds' not found in '$location'"

const FileRedundant = "1611"
const FileRedundantMsg = "Files '$files' found in '$location' but not listed in any configuration"

const IncorrectMetadataField = "1612"
const IncorrectMetadataFieldMsg = "Metadata filed $field is incorrect: $description"

const NameAlreadyTaken = "1700"
const NameAlreadyTakenMsg = "The name '$name' is already taken in '$directory'"

const PackageAlreadyExists = "1701"
const PackageAlreadyExistsMsg = "Alias '$id' is already reserved. Please use another alias."

const UserAvatarNotFound = "1702"
const UserAvatarNotFoundMsg = "User avatar not found for userid: $userid"

const SamlInstanceIsNull = "1703"
const SamlInstanceIsNullMsg = "Saml instance initialized with error. Error: $error"

const SamlInstanceHasError = "1704"
const SamlInstanceHasErrorMsg = "Saml instance has error $error"

const SamlResponseHaveNoUserId = "1705"
const SamlResponseHaveNoUserIdMsg = "Saml response missing user id"

const SamlResponseHasBrokenContent = "1706"
const SamlResponseHasBrokenContentMsg = "Saml response has broken content for user $userId. Error: $error"

const AssertionIsNull = "1707"
const AssertionIsNullMsg = "Assertion from SAML response is null"

const SamlResponseHasParsingError = "1708"
const SamlResponseHasParsingErrorMsg = "Saml response has error in parsing process. Error: $error"

const SamlResponseMissingEmail = "1709"
const SamlResponseMissingEmailMsg = "Saml response missing user email"

const PackageRedirectExists = "1710"
const PackageRedirectExistsMsg = "Package id '$id' is reserved for redirect(old package id)"

const IncorrectRedirectUrlError = "1711"
const IncorrectRedirectUrlErrorMsg = "Incorrect redirect URL $url. Error: $error"

const UsersNotFound = "1800"
const UsersNotFoundMsg = "Users ($users) do not exist"

const NotAvailableRole = "1801"
const NotAvailableRoleMsg = "Requested role $role is not available. I.e. you don't have permission to set the role."

const RoleNotFound = "1802"
const RoleNotFoundMsg = "Role $role doesn't exist"

const RoleCannotBeDeleted = "1803"
const RoleCannotBeDeletedMsg = "You can't delete role $role for $user because its inherited from $package"

const UserWithNoRoles = "1804"
const UserWithNoRolesMsg = "User $user doesn't have any roles for package $packageId"

const OwnRoleNotEditable = "1805"
const OwnRoleNotEditableMsg = "You cannot edit your own role"

const ArchiveSizeExceeded = "1806"
const ArchiveSizeExceededMsg = "Archive size exceeded. Archive size limit - $size"

const PublishFileSizeExceeded = "1807"
const PublishFileSizeExceededMsg = "File size exceeded. File size limit - $size"

const BranchContentSizeExceeded = "1808"
const BranchContentSizeExceededMsg = "Branch content size exceeded. Branch content size limit - $size"

const RoleNotAllowed = "1809"
const RoleNotAllowedMsg = "User(s) with role $role cannot be added to the package"

const InsufficientPrivileges = "1900"
const InsufficientPrivilegesMsg = "You don't have enough privileges to perform this operation"

const EmailAlreadyTaken = "2000"
const EmailAlreadyTakenMsg = "User with email '$email' already exists"

const PasswordTooLong = "2001"
const PasswordTooLongMsg = "Password length exceeds 72 bytes"

const UserNotFound = "2100"
const UserNotFoundMsg = "User with userId = $userId not found"

const PackageDoesntExists = "2101"
const PackageDoesntExistsMsg = "Package with '$id' doesn't exists"

const PackageAlreadyTaken = "2102"
const PackageAlreadyTakenMsg = "Package $packageId is already in use by project $projectId"

const PackageKindIsNotAllowed = "2103"
const PackageKindIsNotAllowedMsg = "Package '$packageId' with kind - '$kind' is not allowed for project integration"

const DefaultReleaseVersionIsNotReleased = "2200"
const DefaultReleaseVersionIsNotReleasedMsg = "Default release version - '$version ' isn't in release status"

const DefaultReleaseVersionHasNotLatestRevision = "2201"
const DefaultReleaseVersionHasNotLatestRevisionMsg = "Default release version - '$version ' has not latest revision"

const OperationNotFound = "2301"
const OperationNotFoundMsg = "Operation $operationId not found in published version $version for package $packageId"

const PreviousVersionNotFound = "2400"
const PreviousVersionNotFoundMsg = "Previous version '$previousVersion' for version '$version' doesn't exist"

const NoPreviousVersion = "2401"
const NoPreviousVersionMsg = "Version '$version' doesn't have a previous version"

const InvalidRevisionFormat = "2500"
const InvalidRevisionFormatMsg = "Version '$version' has invalid revision format"

const PackageIdMismatch = "2501"
const PackageIdMismatchMsg = "PackageId from config $configPackageId doesn't match packageId $packageId from path"

const EmptyDataForPublish = "2502"
const EmptyDataForPublishMsg = "Publish cannot be started without reference and documents"

const VersionNameNotAllowed = "2503"
const VersionNameNotAllowedMsg = "Version name '$version' contains restricted characters ('$character')"

const InvalidPreviousVersionPackage = "2504"
const InvalidPreviousVersionPackageMsg = "Previous version packageId $previousVersionPackageId is same as packageId $packageId"

const PreviousVersionNameNotAllowed = "2505"
const PreviousVersionNameNotAllowedMsg = "Previous Version '$version' contains restricted characters ('@')"

const InvalidSearchParameters = "2600"
const InvalidSearchParametersMsg = "Incorrect search parameters: $error"

const LdapConnectionIsNotCorrect = "2601"
const LdapConnectionIsNotCorrectMsg = "Ldap connection isn't correct. Ldap server - $server. Error - $error"

const LdapConnectionIsNotAllowed = "2602"
const LdapConnectionIsNotAllowedMsg = "Ldap bind connection isn't allowed. Ldap server - $server. Error - $error"

const LdapSearchFailed = "2603"
const LdapSearchFailedMsg = "Ldap search failed. Ldap server - $server. Error - $error"

const PreviousVersionFromRequestIsEmpty = "3001"
const PreviousVersionFromRequestIsEmptyMsg = "Previous version from request is empty"

const InvalidReleaseVersionPatternFormat = "2604"
const InvalidReleaseVersionPatternFormatMsg = "Release Version Pattern '$pattern' has invalid pattern format"

const BuildNotFoundByQuery = "2610"
const BuildNotFoundByQueryMsg = "Build config not found by $query"

const BuildNotFoundById = "2611"
const BuildNotFoundByIdMsg = "Build with $id not found"

const UnsupportedMemberUpdateAction = "4000"
const UnsupportedMemberUpdateActionMsg = "Action $action is is not supported"

const InvalidRolePermission = "4001"
const InvalidRolePermissionMsg = "Permission $permission is invalid"

const RoleAlreadyExists = "4002"
const RoleAlreadyExistsMsg = "Role with id=$roleId already exists"

const RoleNotEditable = "4003"
const RoleNotEditableMsg = "Role '$roleId' cannot be edited"

const NotEnoughPermissionsForRole = "4004"
const NotEnoughPermissionsForRoleMsg = "You don't have enough permissions to manage '$roleId' role"

const RoleDoesntExist = "4005"
const RoleDoesntExistMsg = "Role '$roleId' does not exist"

const MemberRoleNotFound = "4006"
const MemberRoleNotFoundMsg = "User '$userId' doesn't have '$roleId' role for $packageId"

const AllRolesRequired = "4007"
const AllRolesRequiredMsg = "All existing roles are required"

const SysadmNotFound = "4008"
const SysadmNotFoundMsg = "System administrator with userId = $userId not found"

const RoleNameDoesntMatchPattern = "4009"
const RoleNameDoesntMatchPatternMsg = "Role name '$role' doesn't match '$pattern' pattern"

const UnableToChangeOldRevision = "4201"
const UnableToChangeOldRevisionMsg = "Unable to change old revision. You can update only the latest one."

const InvalidCompareVersionReq = "4019"
const InvalidCompareVersionReqMsg = "Compare version req '$compareVersionReq' has incorrect format: $error"

const InvalidDocumentType = "4024"
const InvalidDocumentTypeMsg = "Unexpected document type '$type'"

const InvalidDocumentFormat = "4025"
const InvalidDocumentFormatMsg = "Unexpected document format - '$format'"

const BuildNotOwned = "4300"
const BuildNotOwnedMsg = "You cannot use build '$buildId' since you are not its owner"

const BuildNotFound = "4301"
const BuildNotFoundMsg = "Build '$buildId' doesn't exist"

const BuildAlreadyFinished = "4302"
const BuildAlreadyFinishedMsg = "Build '$buildId' already finished"

const ForbiddenDefaultMigrationBuildParameters = "4401"
const ForbiddenDefaultMigrationBuildParametersMsg = "Config contains forbidden migration build parameters - '$parameters'"

const ChangesAreNotEmpty = "4402"
const ChangesAreNotEmptyMsg = "Changes are not empty when noChangelog is true"

const AgentNotFound = "4500"
const AgentNotFoundMsg = "Agent '$agentId' not found"

const InvalidAgentUrl = "4501"
const InvalidAgentUrlMsg = "Agent url '$url' for agent '$agentId' is not valid"

const InactiveAgent = "4502"
const InactiveAgentMsg = "Agent '$agentId' is not active"

const ProxyFailed = "4503"
const ProxyFailedMsg = "Failed to proxy the request to $url"

const IncompatibleAgentVersion = "4504"
const IncompatibleAgentVersionMsg = "Current version $version of Agent not supported by APIHUB. Please, update this instance."

const ChangesAreEmpty = "4600"
const ChangesAreEmptyMsg = "Changes are empty"

const UnableToChangeExcludeFromSearch = "4700"
const UnableToChangeExcludeFromSearchMsg = "This package cannot be included in global search as parent group/workspace is excluded"

const UnableToGetMigrationDataCleanupResult = "4800"
const UnableToGetMigrationDataCleanupResultMsg = "Cleanup data for specified id not found"

const BuildSourcesNotFound = "4900"
const BuildSourcesNotFoundMsg = "Build sources for '$publishId' build not found"

const SourcesNotFound = "4901"
const SourcesNotFoundMsg = "Sources archive not found for package '$packageId' and version '$versionName'"

const PublishedSourcesDataNotFound = "4902"
const PublishedSourcesDataNotFoundMsg = "Published version source data not found for package '$packageId' and version '$versionName'"

const InvalidComparisonField = "4810"
const InvalidComparisonFieldMsg = "Comparison field '$field' is not valid ($error)"

const ComparisonNotFound = "4811"
const ComparisonNotFoundMsg = "Comparison for versions pair not found (comparisonId=$comparisonId) (packageId:$packageId - version:$version - revision:$revision vs previousPackageId:$previousPackageId - previousVersion:$previousVersion - previousRevision:$previousRevision)"

const PublishedVersionRevisionNotFound = "4812"
const PublishedVersionRevisionNotFoundMsg = "Published version $version with revision $revision not found for package $packageId"

const DuplicateReference = "4813"
const DuplicateReferenceMsg = "Duplicate references are not allowed (refId = $refId, refVersion = $refVersion)"

const MultiplePackageReference = "4814"
const MultiplePackageReferenceMsg = "Multiple references for the same package are not allowed (refId = $refId)"

const ExcludedComparisonReference = "4815"
const ExcludedComparisonReferenceMsg = "Excluded reference found in comparison list (refId = $refId, version = $version, revision = $revision)"

const InvalidGroupingPrefix = "5000"
const InvalidGroupingPrefixMsg = "Grouping prefix has invalid format ($error)"

const DefaultVersionNotFound = "5001"
const DefaultVersionNotFoundMsg = "Package $packageId doesn't have a default version"

const OperationsAreEmpty = "5200"
const OperationsAreEmptyMsg = "Operations are empty"

const UnsupportedFormat = "5100"
const UnsupportedFormatMsg = "Format $format is not supported"

const InvalidURL = "5300"
const InvalidURLMsg = "Url '$url' is not a valid url"

const VersionIsEqualToPreviousVersion = "5400"
const VersionIsEqualToPreviousVersionMsg = "Version '$version' cannot be the same as previous version '$previousVersion'"

const InvalidGraphQLOperationType = "5500"
const InvalidGraphQLOperationTypeMsg = "Unexpected graphQL operation type '$type'"

const InvalidProtobufOperationType = "5501"
const InvalidProtobufOperationTypeMsg = "Unexpected protobuf operation type '$type'"

const UserByEmailNotFound = "6000"
const UserByEmailNotFoundMsg = "User with email = '$email' not found"

const OperationGroupAlreadyExists = "6010"
const OperationGroupAlreadyExistsMsg = "Operation group with groupName=$groupName already exists"

const OperationGroupNotFound = "6011"
const OperationGroupNotFoundMsg = "Operation group with groupName=$groupName doesn't exist"

const OperationGroupNotModifiable = "6012"
const OperationGroupNotModifiableMsg = "You can only modify 'template' and 'description' parameters for autogenerated operation group '$groupName'"

const OverlappingQueryParameter = "6013"
const OverlappingQueryParameterMsg = "Query parameter '$param2' cannot be used in addition to '$param1' parameter"

const GroupingVersionNotAllowed = "6014"
const GroupingVersionNotAllowedMsg = "Cannot add operation from package '$packageId' version '$version' since its not referenced in current package version"

const GroupOperationsLimitExceeded = "6015"
const GroupOperationsLimitExceededMsg = "Operations limit per group ($limit) exceeded"

const EmptyOperationGroupName = "6016"
const EmptyOperationGroupNameMsg = "Operation group name cannot be empty"

const OperationGroupExportTemplateNotFound = "6017"
const OperationGroupExportTemplateNotFoundMsg = "Export template not found for operation group '$groupName'"

const UnsupportedQueryParam = "6100"
const UnsupportedQueryParamMsg = "'$param' query param is supported only for dashboards"

const UnableToDeleteOldRevision = "6205"
const UnableToDeleteOldRevisionMsg = "Unable to delete old revision."

const FromPackageNotFound = "6301"
const FromPackageNotFoundMsg = "Unable to perform package move operation since 'from' package $packageId not found"

const ToParentPackageNotFound = "6302"
const ToParentPackageNotFoundMsg = "Unable to perform package move operation since 'to' parent package $packageId not found"

const TransitionActivityNotFound = "6303"
const TransitionActivityNotFoundMsg = "Transition activity $id not found"

const ToPackageExists = "6304"
const ToPackageExistsMsg = "Unable to perform package move operation since 'to' package $packageId already exists $deletedAt"

const ToPackageRedirectExists = "6305"
const ToPackageRedirectExistsMsg = "Unable to perform package move operation since 'to' package $packageId is already used by 'old' package id which was moved to $newPackageId. " +
	"Add `\"overwriteHistory\": true` parameter if you want to do force move. In this case transition record will be lost and there would be no redirect from $packageId to $newPackageId."

const SinglePrivatePackageAllowed = "6400"
const SinglePrivatePackageAllowedMsg = "Only one private package allowed for user"

const PrivateWorkspaceIdAlreadyTaken = "6401"
const PrivateWorkspaceIdAlreadyTakenMsg = "Id '$id' cannot be used for private workspace since it's already used by another user or package"

const PrivateWorkspaceIdDoesntExist = "6402"
const PrivateWorkspaceIdDoesntExistMsg = "User '$userId' doesn't have a private workspace"

const PrivateWorkspaceNotModifiableMsg = "Only sysadmin can modify private workspaces"

const OperationModelNotFound = "6410"
const OperationModelNotFoundMsg = "Model '$modelName' doesn't exist for operation '$operationId'"

const InvalidDocumentTransformation = "6217"
const InvalidDocumentTransformationMsg = "Document transformation value $value is unknown"

const UnknownBuildType = "6270"
const UnknownBuildTypeMsg = "Unknown build type: $type"

const TransformedDocumentsNotFound = "6280"
const TransformedDocumentsNotFoundMsg = "Transformed documents not found. Package id - '$packageId', version - '$version', apiType - '$apiType', groupName = '$groupName'"

const UnknownResponseFormat = "6290"
const UnknownResponseFormatMsg = "Unknown response format: $format"

const InvalidTextFilterFormatForOperationCustomTag = "6411"
const InvalidTextFilterFormatForOperationCustomTagMsg = "Invalid textFilter format for search by operation custom tag. textFilter value - '$textFilter'"

const PackageVersionCannotBeCopied = "6420"
const PackageVersionCannotBeCopiedMsg = "Version '$version' from package '$packageId' cannot be copied to '$targetPackageId' package: $error"

const FormatNotSupportedForBuildType = "6500"
const FormatNotSupportedForBuildTypeMsg = "Format '$format' is not supported for '$buildType' buildType"

const InvalidGroupExportTemplateType = "6501"
const InvalidGroupExportTemplateTypeMsg = "Template field should only contain a file or an empty string"

const InvalidMultipartFileType = "6502"
const InvalidMultipartFileTypeMsg = "'$field' field should only contain a file or an empty string"

const GitIntegrationUnsupportedHookEventType = "6600"
const GitIntegrationUnsupportedHookEventTypeMsg = "Event type '$type' is not supported"

const AliasContainsRunenvChars = "6601"
const AliasContainsRunenvCharsMsg = "The alias 'RUNENV' is reserved for internal use. Please use another alias"

const GitVersionPublishFileNotFound = "6610"
const GitVersionPublishFileNotFoundMsg = "Version publish file for project with id $projectId and branch $branch doesn't exist"

const GitVersionPublishFileInvalid = "6611"
const GitVersionPublishFileInvalidMsg = "Version publish file for project with id $projectId and branch $branch is invalid"

const PublishProcessNotFound = "6700"
const PublishProcessNotFoundMsg = "Publish process with publishId=$publishId not found"

const UnsupportedApiType = "6710"
const UnsupportedApiTypeMsg = "Api type $apiType is not supported for this operation"

const EmptyCSVFile = "6800"
const EmptyCSVFileMsg = "CSV file is empty"

const InvalidCSVFile = "6801"
const InvalidCSVFileMsg = "CSV file has invalid format: $error"

const InvalidPackageKind = "6802"
const InvalidPackageKindMsg = `Action is not allowed for package with kind="$kind", allowed kind - "$allowedKind"`

const HostNotAllowed = "6900"
const HostNotAllowedMsg = "Host not allowed: $host"

const PersonalAccessTokenLimitExceeded = "7000"
const PersonalAccessTokenLimitExceededMsg = "Unable to create personal access token since the limit $limit is exceeded"

const PersonalAccessTokenNameIsUsed = "7001"
const PersonalAccessTokenNameIsUsedMsg = "Personal access token name '$name' is already used"

const PersonalAccessTokenIncorrectExpiry = "7002"
const PersonalAccessTokenIncorrectExpiryMsg = "Allowed values for '$param' are -1, 1+"

const PersonalAccessTokenNotFound = "7003"
const PersonalAccessTokenNotFoundMsg = "Personal access token with id '$id' not found"

const PersonalAccessTokenHeaderIsEmpty = "7004"
const PersonalAccessTokenHeaderIsEmptyMsg = "Personal Access Token header is empty"

const PersonalAccessTokenNotValid = "7005"
const PersonalAccessTokenNotValidMsg = "Personal access token is not valid"

const IncorrectOASExtensions = "7101"
const IncorrectOASExtensionsMsg = "OAS extension is required to be have 'x-' prefix. Incorrect extensions: $incorrectExt"

const DuplicateOASExtensionsNotAllowed = "7102"
const DuplicateOASExtensionsNotAllowedMsg = "Duplicate OAS extension not allowed: $duplicates"

const ExportProcessNotFound = "7201"
const ExportProcessNotFoundMsg = "Export process with exportId=$exportId not found"

const ExportFormatUnknown = "7202"
const ExportFormatUnknownMsg = "Export format $format is unknown"

const ExternalIDPNotFound = "7300"
const ExternalIDPNotFoundMsg = "External IDP with id '$id' not found"

const OIDCAuthenticationFailed = "7301"
const OIDCAuthenticationFailedMsg = "Failed to start OIDC authentication flow: $error"

const OIDCCallbackFailed = "7302"
const OIDCCallbackFailedMsg = "OIDC callback processing failed: $error"

const OIDCTokenProcessingFailed = "7303"
const OIDCTokenProcessingFailedMsg = "OIDC token processing failed: $error"

const OIDCUserProcessingFailed = "7304"
const OIDCUserProcessingFailedMsg = "OIDC user processing failed: $error"

const FilesLimitExceeded = "7400"
const FilesLimitExceededMsg = "Files limit exceeded. Maximum allowed number of files is $maxFiles"
const BranchFilesLimitExceededMsg = "Branch contains too many files. Maximum allowed number of files is $maxFiles"

const HeadersLimitExceeded = "7401"
const HeadersLimitExceededMsg = "HTTP headers limit exceeded. Maximum allowed number of headers is $maxHeaders"

const HeaderValuesLimitExceeded = "7402"
const HeaderValuesLimitExceededMsg = "HTTP header values limit exceeded for key '$key'. Maximum allowed number of values is $maxValues"

const OperationsMigrationConflict = "7500"
const OperationsMigrationConflictMsg = "Unable to start migration due to conflict: $reason, please try again later"

const VersionInternalDocumentNotFound = "7600"
const VersionInternalDocumentNotFoundMsg = "Version internal document with hash $hash not found"

const ComparisonInternalDocumentNotFound = "7601"
const ComparisonInternalDocumentNotFoundMsg = "Comparison internal document with hash $hash not found"

const InvalidAsyncAPIOperationAction = "7700"
const InvalidAsyncAPIOperationActionMsg = "Unexpected async API operation action '$action'"

const BuildResultNotFound = "7800"
const BuildResultNotFoundMsg = "Build result for '$buildId' build not found"

const OperationGroupTemplateNotSupported = "7900"
const OperationGroupTemplateNotSupportedMsg = "Export template is not supported for '$apiType' API type"

const DuplicateOperationData = "8000"
const DuplicateOperationDataMsg = "Invalid build result. Operations have identical data: operationIds='$operationIds'"

const TemplateSizeExceeded = "8100"
const TemplateSizeExceededMsg = "Template file size exceeded. Template size limit - $size"

const InvalidTemplateFileExtension = "8101"
const InvalidTemplateFileExtensionMsg = "Template file extension '$extension' is not allowed. Allowed extensions: $allowedExtensions"

const InvalidTemplateContent = "8102"
const InvalidTemplateContentMsg = "Template file content is not valid $format"

const InvalidShareabilityStatus = "8200"
const InvalidShareabilityStatusMsg = "Allowed shareability statuses list contains unsupported value '$value'"

const InvalidShareabilityReportStructure = "8300"
const InvalidShareabilityReportStructureMsg = "Shareability report file has invalid structure: $details"

const InvalidShareabilityReportRow = "8301"
const InvalidShareabilityReportRowMsg = "Shareability report row $row is invalid: $details"

const ShareabilityReportDuplicateRow = "8302"
const ShareabilityReportDuplicateRowMsg = "Shareability report contains duplicate document entry at rows $firstRow and $secondRow (packageId=$packageId, version=$version, slug=$slug)"

const ShareabilityReportVersionNotFound = "8303"
const ShareabilityReportVersionNotFoundMsg = "Version '$version' not found for package '$packageId' (row $row)"

const ShareabilityReportDocumentNotFound = "8304"
const ShareabilityReportDocumentNotFoundMsg = "Document with slug '$slug' not found for package '$packageId' version '$version' (row $row)"

const ShareabilityReportSizeExceeded = "8305"
const ShareabilityReportSizeExceededMsg = "Shareability report file size exceeded. File size limit - $size"

const PublishNotAllowedForPackageKind = "8400"
const PublishNotAllowedForPackageKindMsg = "Publication is allowed only for the following package kinds: $allowedKinds, but target package has kind=$kind"

const DdlEntityNotFound = "8401"
const DdlEntityNotFoundMsg = "DDL entity $ddlEntityId not found"

const McpEntityNotFound = "8402"
const McpEntityNotFoundMsg = "MCP entity $mcpEntityId not found"

const DdlTableGroupAlreadyExists = "8403"
const DdlTableGroupAlreadyExistsMsg = "DDL table group with groupName=$groupName already exists"

const DdlTableGroupNotFound = "8404"
const DdlTableGroupNotFoundMsg = "DDL table group with groupName=$groupName doesn't exist"

const EmptyDdlTableGroupName = "8405"
const EmptyDdlTableGroupNameMsg = "DDL table group name cannot be empty"

const DdlTableGroupTablesLimitExceeded = "8406"
const DdlTableGroupTablesLimitExceededMsg = "DDL tables limit per group ($limit) exceeded"

const DdlTableGroupVersionNotAllowed = "8407"
const DdlTableGroupVersionNotAllowedMsg = "Cannot add a DDL entity from package '$packageId' version '$version' since it is not referenced in the current package version"

const ReferencedByDashboard = "8500"
const VersionReferencedByDashboardMsg = "Cannot delete version $version of package $packageId: it is referenced by these dashboard versions: $dashboards. Remove the references or delete the dashboards, then retry."
const PackageReferencedByDashboardMsg = "Cannot delete package $packageId: it is referenced by these dashboard versions: $dashboards. Remove the references or delete the dashboards, then retry."
const GroupOrWorkspaceReferencedByDashboardMsg = "Cannot delete $kind $packageId: it contains packages that are referenced by dashboards: $packages. Remove the references or delete the dashboards, then retry."

const InvalidReleaseVersionChain = "8600"
const ReleaseVersionPreviousVersionNotReleaseMsg = "Version $version for package $packageId cannot be published with the 'release' status because previous version $previousVersion for package $previousVersionPackageId is in the 'draft' status. Change the previous version to 'release', or publish this version as a draft."
const VersionStatusChangePreviousVersionNotReleaseMsg = "Version $version for package $packageId cannot be changed to the 'release' status because previous version $previousVersion for package $previousVersionPackageId is in the 'draft' status. Change the previous version to 'release', then retry."
const VersionReferencedAsPreviousByReleaseMsg = "Version $version for package $packageId cannot be changed to the 'draft' status because it is the previous version of: $releaseVersions"

const RequestTimeout = "8700"
const RequestTimeoutMsg = "The request timed out. Please try again."

const RequestCancelled = "8701"
const RequestCancelledMsg = "The request was cancelled before it completed. Retry the request."

const VersionHasErrors = "8800"
const VersionStatusChangeWithErrorsMsg = "Version $version for package $packageId cannot be changed to the 'release' status because it or its changelog contains errors. Fix them and republish the version."
const PreviousVersionHasErrorsMsg = "Version $previousVersion for package $previousVersionPackageId cannot be used as the previous version because it or its changelog contains errors, so the calculated changes would be unreliable."
const ReferencedVersionHasErrorsMsg = "Version $version for package $packageId cannot be referenced by a dashboard with the 'release' status because it or its changelog contains errors. Publish the dashboard as a draft, or exclude the reference."
const ReleasePublishWithErrorsMsg = "Version $version for package $packageId cannot be published with the 'release' status because it contains errors. Publish the version as a draft for troubleshooting."
const VersionCopyWithErrorsMsg = "Version $version for package $packageId cannot be copied with the 'release' status because it contains errors."
const ErroredVersionUsedAsPreviousMsg = "Version $version for package $packageId cannot be published because it contains errors and is the previous version of: $dependentVersions. Fix the errors, or change the previous version of those versions, then retry."

const AutoGroupDuplicateConditions = "8900"
const AutoGroupDuplicateConditionsMsg = "Duplicate conditions for $extensions"

const AutoGroupConflictingConditions = "8901"
const AutoGroupConflictingConditionsMsg = "Conflicting conditions for $extensions"

const OperationGroupNameAmbiguous = "8902"
const OperationGroupNameAmbiguousMsg = "Several operation groups of different types have groupName=$groupName. Specify groupType"

const InvalidAutoGroupRule = "8903"
const InvalidAutoGroupRuleMsg = "Parameter 'rule' is not a valid JSON representation of an auto group rule"

const InvalidAutoGroupRuleOperator = "8904"
const InvalidAutoGroupRuleOperatorMsg = "Rule operator '$operator' is not supported"

const InvalidAutoGroupConditionsNumber = "8905"
const InvalidAutoGroupConditionsNumberMsg = "A rule must contain from 1 to $limit conditions"

const InvalidAutoGroupExtension = "8906"
const InvalidAutoGroupExtensionMsg = "Extension name '$extension' must start with lowercase 'x-'"

const InvalidAutoGroupConditionOperator = "8907"
const InvalidAutoGroupConditionOperatorMsg = "Operator '$operator' of the condition on extension '$extension' is not supported"

const InvalidAutoGroupValuesNumber = "8908"
const InvalidAutoGroupValuesNumberMsg = "The condition with operator '$operator' on extension '$extension' must contain from 1 to $limit values"

const AutoGroupIsPresentWithValues = "8909"
const AutoGroupIsPresentWithValuesMsg = "The condition with operator 'isPresent' on extension '$extension' must not contain values"

const AutoGroupExtensionNotListable = "8910"
const AutoGroupExtensionNotListableMsg = "Extension '$extension' has no selectable values in this version, so only operator '$operator' is supported"

const AutoGroupNoOperations = "8911"
const AutoGroupNoOperationsMsg = "Cannot create an auto operation group because the version has no operations of API type '$apiType'"

const GroupTypeWithoutGroup = "8912"
const GroupTypeWithoutGroupMsg = "Query parameter 'groupType' requires parameter 'group'"

const AutoOperationGroupNotModifiable = "8913"
const AutoOperationGroupNotModifiableMsg = "Auto operation group '$groupName' can only be changed or deleted through the endpoints that take the group type"

const OperationGroupFieldNotModifiable = "8914"
const OperationGroupFieldNotModifiableMsg = "Parameter '$param' is not supported for operation groups of type '$groupType'"

const AutoOperationGroupNotCalculated = "8915"
const AutoOperationGroupNotCalculatedMsg = "Operations of auto operation group '$groupName' are not calculated. Update the group to calculate them"

// AI Chat error codes (APIHUB-AI-*). Each public error has a Code constant; variant
// messages reuse the parent Code (same pattern as InvalidParameterValue + InvalidLimitMsg).

const AiChatNotFound = "APIHUB-AI-3001"
const AiChatNotFoundMsg = "chat with chatId = $chatId not found"

const AiChatValidationFailed = "APIHUB-AI-4001"
const AiChatValidationFailedMsg = "Message validation failed"
const AiChatMessageTooLongMsg = "Message exceeds maximum length of $max characters"
const AiChatInvalidBeforeCursorMsg = "Invalid before cursor"
const AiChatEmptyBodyMsg = "Empty body"

const AiChatPinLimitExceeded = "APIHUB-AI-4003"
const AiChatPinLimitExceededMsg = "Cannot pin chat: user already has $max pinned chats (the limit is $max)"

const AiChatInternalError = "APIHUB-AI-5000"
const AiChatInternalErrorMsg = "Internal error"
const AiChatIdempotentReplayFailedMsg = "Idempotent replay failed"
const AiChatIdempotentRetryFailedMsg = "Idempotent retry failed"
const AiChatStreamingNotSupportedMsg = "Streaming not supported"

const AiChatLLMError = "APIHUB-AI-5001"
const AiChatLLMErrorMsg = "LLM provider error"

const AiChatTurnTimedOut = "APIHUB-AI-5002"
const AiChatTurnTimedOutMsg = "The assistant did not finish this message within the allowed time. Retry, or split your request into smaller steps."

// Ephemeral file error codes (APIHUB-EF-*). Each public error has a Code constant; variant
// messages reuse the parent Code (same pattern as InvalidParameterValue + InvalidLimitMsg).

const EphemeralFileNotFound = "APIHUB-EF-3001"
const EphemeralFileNotFoundMsg = "ephemeral file with fileId = $fileId not found"

const EphemeralFileTokenInvalid = "APIHUB-EF-3002"
const EphemeralFileTokenInvalidMsg = "Invalid download token"
const EphemeralFileTokenFileMismatchMsg = "download token is not valid for this file"

const EphemeralFileTokenMissing = "APIHUB-EF-3003"
const EphemeralFileTokenMissingMsg = "Missing token query parameter"

const EphemeralFileTokenExpired = "APIHUB-EF-4101"
const EphemeralFileTokenExpiredMsg = "download token expired, please request the file again"
