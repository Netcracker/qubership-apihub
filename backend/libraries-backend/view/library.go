package view

import (
	"fmt"
	"regexp"
	"strings"
	"time"
)

type Language string

const (
	LanguageJava Language = "java"
	LanguageGo   Language = "go"
	LanguageJs   Language = "js"
)

func (l Language) Valid() bool {
	switch l {
	case LanguageJava, LanguageGo, LanguageJs:
		return true
	}
	return false
}

// DefaultLibraryRole is the role id stored when a library is created without one.
// It is the same slug portal-backend stores on a package.
const DefaultLibraryRole = "viewer"

// NormalizeDefaultRole returns the role id to persist. An empty role is DefaultLibraryRole.
// Any other role is lowercased to the slug portal-backend stores.
func NormalizeDefaultRole(role string) string {
	role = strings.ToLower(role)
	if role == "" {
		return DefaultLibraryRole
	}
	return role
}

// LibraryCoordinates addresses a library inside its repository. Which fields carry meaning depends on
// the library's Language: Maven group/artifact for java, a module path for go, a package name and
// optional scope for js. CoordinatesKey derives the normalised lookup string from them.
type LibraryCoordinates struct {
	GroupId     string `json:"groupId,omitempty"`
	ArtifactId  string `json:"artifactId,omitempty"`
	Classifier  string `json:"classifier,omitempty"`
	ModulePath  string `json:"modulePath,omitempty"`
	PackageName string `json:"packageName,omitempty"`
	Scope       string `json:"scope,omitempty"`
}

// CoordinatesKey normalises the coordinates of one language into the string the database indexes and
// uniqueness checks use. It fails when the fields the language requires are missing.
func (c LibraryCoordinates) CoordinatesKey(language Language) (string, error) {
	switch language {
	case LanguageJava:
		if c.GroupId == "" || c.ArtifactId == "" {
			return "", fmt.Errorf("java coordinates require groupId and artifactId")
		}
		if err := c.validateMaven(); err != nil {
			return "", err
		}
		key := c.GroupId + ":" + c.ArtifactId
		if c.Classifier != "" {
			key += ":" + c.Classifier
		}
		return key, nil
	case LanguageGo:
		if c.ModulePath == "" {
			return "", fmt.Errorf("go coordinates require modulePath")
		}
		return c.ModulePath, nil
	case LanguageJs:
		if c.PackageName == "" {
			return "", fmt.Errorf("js coordinates require packageName")
		}
		if c.Scope != "" {
			return strings.TrimSuffix(c.Scope, "/") + "/" + c.PackageName, nil
		}
		return c.PackageName, nil
	}
	return "", fmt.Errorf("unknown language '%s'", language)
}

// mavenPartPattern is the character set Maven allows in a groupId, artifactId, or classifier. It also
// rules out ':' and '/', which would corrupt the coordinates key and the metadata URL.
var mavenPartPattern = regexp.MustCompile(`^[A-Za-z0-9_\-.]+$`)

func (c LibraryCoordinates) validateMaven() error {
	parts := []struct{ name, value string }{
		{"groupId", c.GroupId},
		{"artifactId", c.ArtifactId},
	}
	if c.Classifier != "" {
		parts = append(parts, struct{ name, value string }{"classifier", c.Classifier})
	}
	for _, part := range parts {
		if !mavenPartPattern.MatchString(part.value) {
			return fmt.Errorf("%s '%s' may contain only letters, digits, '_', '-' and '.'", part.name, part.value)
		}
	}
	for _, segment := range strings.Split(c.GroupId, ".") {
		if segment == "" {
			return fmt.Errorf("groupId '%s' must not contain empty segments", c.GroupId)
		}
	}
	return nil
}

// Gav renders the Maven coordinates of a version as the `groupId:artifactId:version` string the Java
// worker expects in a build task's metadata.
func (c LibraryCoordinates) Gav(version string) string {
	gav := c.GroupId + ":" + c.ArtifactId + ":" + version
	if c.Classifier != "" {
		gav += ":" + c.Classifier
	}
	return gav
}

type LibraryCreateReq struct {
	Alias           string             `json:"alias"`
	Name            string             `json:"name"`
	Description     string             `json:"description,omitempty"`
	Language        Language           `json:"language"`
	Repository      string             `json:"repository"`
	ParentPackageId string             `json:"parentPackageId"`
	Coordinates     LibraryCoordinates `json:"coordinates"`
	DefaultRole     string             `json:"defaultRole,omitempty"`
}

// LibraryUpdateReq is a PATCH body: a nil field is left untouched. Alias, parent package, repository,
// language, and coordinates are immutable after creation and therefore absent here.
type LibraryUpdateReq = CatalogUpdateReq

type Library struct {
	LibraryId       string             `json:"libraryId"`
	Alias           string             `json:"alias"`
	Name            string             `json:"name"`
	Description     string             `json:"description,omitempty"`
	Language        Language           `json:"language"`
	Repository      string             `json:"repository"`
	ParentPackageId string             `json:"parentPackageId,omitempty"`
	Coordinates     LibraryCoordinates `json:"coordinates"`
	CoordinatesKey  string             `json:"coordinatesKey"`
	DefaultRole     string             `json:"defaultRole,omitempty"`
	IsFavorite      bool               `json:"isFavorite"`
	CreatedAt       time.Time          `json:"createdAt"`
	CreatedBy       string             `json:"createdBy"`
	// Permissions is what the caller may do with this library. An empty list is omitted.
	Permissions []string `json:"permissions,omitempty"`
}

// LastReleaseVersionDetails is the portal-backend package-list shape used for Latest Release / BWC Status columns.
type LastReleaseVersionDetails struct {
	Version string                    `json:"version"`
	Summary *LastReleaseChangeSummary `json:"summary,omitempty"`
}

// LastReleaseChangeSummary mirrors portal-backend ChangeSummary JSON field names for UI reuse.
type LastReleaseChangeSummary struct {
	Breaking     int `json:"breaking"`
	SemiBreaking int `json:"semi-breaking"`
	Deprecated   int `json:"deprecated"`
	NonBreaking  int `json:"non-breaking"`
	Annotation   int `json:"annotation"`
	Unclassified int `json:"unclassified"`
}

// CatalogItem returns the fields used for authorization.
func (l Library) CatalogItem() CatalogItem {
	return CatalogItem{
		CatalogItemId:   l.LibraryId,
		Kind:            KindLibrary,
		ParentPackageId: l.ParentPackageId,
		DefaultRole:     l.DefaultRole,
	}
}
