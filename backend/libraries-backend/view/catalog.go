package view

import "time"

type CatalogKind string

const (
	KindLibrary   CatalogKind = "library"
	KindDashboard CatalogKind = "dashboard"
)

func (k CatalogKind) Valid() bool {
	return k == KindLibrary || k == KindDashboard
}

type CatalogItem struct {
	CatalogItemId             string                     `json:"catalogItemId"`
	Kind                      CatalogKind                `json:"kind"`
	Alias                     string                     `json:"alias"`
	Name                      string                     `json:"name"`
	Description               string                     `json:"description,omitempty"`
	ParentPackageId           string                     `json:"parentPackageId"`
	DefaultRole               string                     `json:"defaultRole"`
	IsFavorite                bool                       `json:"isFavorite"`
	CreatedAt                 time.Time                  `json:"createdAt"`
	CreatedBy                 string                     `json:"createdBy"`
	Language                  Language                   `json:"language,omitempty"`
	Repository                string                     `json:"repository,omitempty"`
	Coordinates               *LibraryCoordinates        `json:"coordinates,omitempty"`
	CoordinatesKey            string                     `json:"coordinatesKey,omitempty"`
	LastReleaseVersionDetails *LastReleaseVersionDetails `json:"lastReleaseVersionDetails,omitempty"`
}

type CatalogItems struct {
	Items []CatalogItem `json:"items"`
}

type CatalogListReq struct {
	Workspace                 string
	FullText                  bool
	Kind                      CatalogKind
	Repository                string
	Language                  Language
	ParentPackageId           string
	ShowAllDescendants        bool
	TextFilter                string
	OnlyFavorite              bool
	LastReleaseVersionDetails bool
	Limit                     int
	Page                      int
	ReadScope                 CatalogReadScope
}

// CatalogReadScope limits the catalog to items the caller may read.
// Unrestricted skips the filter. Otherwise an item matches when its parent is a root or a
// descendant of one, when its default role is listed in ReadRoleIds, or when the caller holds a
// direct role listed in ReadRoleIds.
type CatalogReadScope struct {
	Unrestricted bool
	Roots        []string
	UserId       string
	ReadRoleIds  []string
}

type CatalogUpdateReq struct {
	Name        *string `json:"name,omitempty"`
	Description *string `json:"description,omitempty"`
	DefaultRole *string `json:"defaultRole,omitempty"`
}
