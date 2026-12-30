package exception

import (
	"fmt"
	"strings"
)

type CustomError struct {
	Status  int                    `json:"status"`
	Code    string                 `json:"code,omitempty"`
	Message string                 `json:"message,omitempty"`
	Params  map[string]interface{} `json:"params,omitempty"`
	Debug   string                 `json:"debug,omitempty"`
}

func (c CustomError) Error() string {
	msg := c.Message
	for k, v := range c.Params {
		msg = strings.ReplaceAll(msg, "$"+k, fmt.Sprintf("%v", v))
	}
	return msg
}

// Codes shared with the other APIHUB services keep the numbers those services use, so a client can treat
// them uniformly.

const IncorrectParamType = "5"
const IncorrectParamTypeMsg = "$param parameter should be $type"

const InvalidURLEscape = "6"
const InvalidURLEscapeMsg = "Failed to unescape parameter $param"

const InvalidParameterValue = "9"
const InvalidParameterValueMsg = "Value '$value' is not allowed for parameter $param"
const InvalidAliasMsg = "Value '$value' is not allowed for parameter $param. An alias is 1 to $maxLength characters long and contains only Latin letters (a-z, A-Z), digits, underscores, and hyphens"
const InvalidLimitMsg = "Value '$value' is not allowed for parameter limit. Allowed values are in range 1:$maxLimit"

const BadRequestBody = "10"
const BadRequestBodyMsg = "Failed to decode body"
const EmptyPatchMsg = "At least one of status and labels is required"

const RequiredParamsMissing = "15"
const RequiredParamsMissingMsg = "Required parameters are missing: $params"

const NoApihubAccess = "200"
const NoApihubAccessMsg = "No access to Apihub with code: $code. Probably incorrect configuration: api key."

const IncorrectMultipartFile = "1000"
const IncorrectMultipartFileMsg = "Unable to read Multipart file"

const InsufficientPrivileges = "1900"
const InsufficientPrivilegesMsg = "You don't have enough privileges to perform this operation"

const NotEnoughPermissionsForRole = "4004"
const NotEnoughPermissionsForRoleMsg = "You don't have enough permissions to manage '$roleId' role"

const RoleDoesntExist = "4005"
const RoleDoesntExistMsg = "Role '$roleId' does not exist"
const UserNotFound = "2100"
const UserNotFoundMsg = "User with userId = $userId not found"
const UserByEmailNotFound = "6000"
const UserByEmailNotFoundMsg = "User with email = '$email' not found"
const MemberRoleNotFound = "4006"
const MemberRoleNotFoundMsg = "User '$userId' doesn't have '$roleId' role for $catalogItemId"
const UnsupportedMemberUpdateAction = "4000"
const UnsupportedMemberUpdateActionMsg = "Action '$action' is not supported"

// Codes of this service.

const LibraryNotFound = "3000"
const LibraryNotFoundMsg = "Library $libraryId is not found"

const LibraryAlreadyExists = "3001"
const LibraryAlreadyExistsMsg = "A library with the same repository and coordinates is already tracked as library $libraryId"

const InvalidCoordinates = "3002"
const InvalidCoordinatesMsg = "Coordinates are not valid for language '$language': $details"

const CatalogItemIdAlreadyExists = "3004"
const CatalogItemIdAlreadyExistsMsg = "Catalog item $catalogItemId already exists or was deleted. Choose another alias."

const ParentPackageNotFound = "3005"
const ParentPackageNotFoundMsg = "Parent package '$packageId' is not found"

const RepositoryNotFound = "3003"
const RepositoryNotFoundMsg = "Repository '$repository' is not configured"

const LibraryVersionNotFound = "3100"
const LibraryVersionNotFoundMsg = "Version $version of library $libraryId is not found"

const LibraryVersionAlreadyExists = "3101"
const LibraryVersionAlreadyExistsMsg = "This version is already imported for the library"

const LanguageNotSupported = "3102"
const LanguageNotSupportedMsg = "Importing a version is not supported for language '$language'; only '$supported' has a build worker"

const LibraryArtifactNotFound = "3103"
const LibraryArtifactNotFoundMsg = "Artifact $artifact is not found in repository '$repository'"

const RegistryRequestFailed = "3104"
const RegistryRequestFailedMsg = "Failed to read artifact metadata from registry '$registryId'"

const PreviousVersionNotFound = "3105"
const PreviousVersionNotFoundMsg = "Previous version $previousVersion of library $libraryId is not found"

const LibraryClassNotFound = "3106"
const LibraryClassNotFoundMsg = "Class $classId is not found in version $version of library $libraryId"

const ImportAlreadyRunning = "3107"
const ImportAlreadyRunningMsg = "Version $version of library $libraryId is already being imported by build $buildId"

const LibraryComparisonNotFound = "3200"
const LibraryComparisonNotFoundMsg = "No comparison has been computed yet for this version pair"

const BuildNotOwned = "3301"
const BuildNotOwnedMsg = "Build $buildId is not assigned to builder $builderId"

const InvalidBuildStatus = "3302"
const InvalidBuildStatusMsg = "Value '$status' is not allowed for parameter status"

const BuildResultMissing = "3303"
const BuildResultMissingMsg = "Part '$part' is required when status is '$status'"

const InvalidBuildResult = "3304"
const InvalidBuildResultMsg = "Failed to read the build result: $details"

const BuildNotFound = "3305"
const BuildNotFoundMsg = "Build $buildId is not found"

const CatalogItemNotFound = "3400"
const CatalogItemNotFoundMsg = "Catalog item $catalogItemId was not found"

const DashboardNotFound = "3401"
const DashboardNotFoundMsg = "Dashboard $dashboardId was not found"

const DashboardDependenciesNotVisible = "3402"
const DashboardDependenciesNotVisibleMsg = "A dashboard dependency is missing or unreadable"
