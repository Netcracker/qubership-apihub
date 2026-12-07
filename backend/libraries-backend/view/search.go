package view

type SearchResultLibrary struct {
	LibraryId      string   `json:"libraryId"`
	Name           string   `json:"name"`
	Alias          string   `json:"alias,omitempty"`
	Language       Language `json:"language,omitempty"`
	Repository     string   `json:"repository,omitempty"`
	CoordinatesKey string   `json:"coordinatesKey,omitempty"`
}

type SearchLibrariesResult struct {
	Libraries []SearchResultLibrary `json:"libraries"`
}

type SearchResultClass struct {
	LibraryId     string    `json:"libraryId"`
	Version       string    `json:"version"`
	ClassId       string    `json:"classId"`
	QualifiedName string    `json:"qualifiedName"`
	PackageName   string    `json:"packageName,omitempty"`
	Kind          ClassKind `json:"kind,omitempty"`
	MethodId      string    `json:"methodId,omitempty"`
	Signature     string    `json:"signature,omitempty"`
}

type SearchClassesResult struct {
	Classes []SearchResultClass `json:"classes"`
}

// SearchVisibility limits a search to one workspace. Roots are the packages inside that workspace the caller
// can read. An empty Roots list matches nothing. A system administrator's only root is the workspace id.
type SearchVisibility struct {
	Roots []string
}

// PackageVisibilityRoots is the portal-backend answer for one workspace.
type PackageVisibilityRoots struct {
	Roots []string `json:"roots"`
}

// CallerPackageVisibility is the portal-backend answer for every package the caller may read.
// Unrestricted is a system administrator, or an API key that can read every package.
type CallerPackageVisibility struct {
	Unrestricted bool     `json:"unrestricted"`
	Roots        []string `json:"roots"`
}

type SearchLibrariesReq struct {
	Workspace  string
	TextFilter string
	Language   Language
	Repository string
	Limit      int
	Page       int
	Visibility SearchVisibility
}

type SearchClassesReq struct {
	Workspace  string
	TextFilter string
	LibraryId  string
	Version    string
	Kind       []ClassKind
	Limit      int
	Page       int
	Visibility SearchVisibility
}
