package entity

import (
	"encoding/json"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

type CatalogItemEntity struct {
	tableName struct{} `pg:"catalog,alias:catalog"`

	Kind            view.CatalogKind       `pg:"kind,type:varchar,notnull"`
	Id              string                 `pg:"id,pk,type:varchar"`
	Alias           string                 `pg:"alias,type:varchar"`
	Name            string                 `pg:"name,type:varchar"`
	Description     string                 `pg:"description,type:text"`
	Language        string                 `pg:"language,type:varchar"`
	Repository      string                 `pg:"repository,type:varchar"`
	ParentPackageId string                 `pg:"parent_package_id,type:varchar"`
	Coordinates     map[string]interface{} `pg:"coordinates,type:jsonb"`
	CoordinatesKey  string                 `pg:"coordinates_key,type:varchar"`
	DefaultRole     string                 `pg:"default_role,type:varchar,notnull"`
	CreatedAt       time.Time              `pg:"created_at,type:timestamp without time zone,notnull"`
	CreatedBy       string                 `pg:"created_by,type:varchar,notnull"`
	DeletedAt       *time.Time             `pg:"deleted_at,type:timestamp without time zone"`
	DeletedBy       string                 `pg:"deleted_by,type:varchar"`
}

// CatalogItemWithFavoriteEntity carries the per-caller favorite flag that the catalog query joins in.
type CatalogItemWithFavoriteEntity struct {
	tableName struct{} `pg:"catalog,alias:catalog"`

	CatalogItemEntity
	IsFavorite bool `pg:"is_favorite,type:boolean"`
}

// CoordinatesMap renders typed coordinates as the jsonb document stored on the row. Only the fields the
// language uses are written, so a Maven library does not carry empty npm keys.
func CoordinatesMap(coordinates view.LibraryCoordinates) (map[string]interface{}, error) {
	raw, err := json.Marshal(coordinates)
	if err != nil {
		return nil, err
	}
	var asMap map[string]interface{}
	if err := json.Unmarshal(raw, &asMap); err != nil {
		return nil, err
	}
	return asMap, nil
}

func coordinatesView(stored map[string]interface{}) view.LibraryCoordinates {
	var coordinates view.LibraryCoordinates
	raw, err := json.Marshal(stored)
	if err != nil {
		return coordinates
	}
	// A document that does not parse into the typed shape leaves the zero value; CoordinatesKey on the row
	// stays authoritative for lookup either way.
	_ = json.Unmarshal(raw, &coordinates)
	return coordinates
}

func MakeLibraryView(ent CatalogItemEntity, isFavorite bool) view.Library {
	return view.Library{
		LibraryId:       ent.Id,
		Alias:           ent.Alias,
		Name:            ent.Name,
		Description:     ent.Description,
		Language:        view.Language(ent.Language),
		Repository:      ent.Repository,
		ParentPackageId: ent.ParentPackageId,
		Coordinates:     coordinatesView(ent.Coordinates),
		CoordinatesKey:  ent.CoordinatesKey,
		DefaultRole:     ent.DefaultRole,
		IsFavorite:      isFavorite,
		CreatedAt:       ent.CreatedAt,
		CreatedBy:       ent.CreatedBy,
	}
}

func MakeCatalogItemView(ent CatalogItemEntity, isFavorite bool) view.CatalogItem {
	result := view.CatalogItem{
		CatalogItemId:   ent.Id,
		Kind:            ent.Kind,
		Alias:           ent.Alias,
		Name:            ent.Name,
		Description:     ent.Description,
		ParentPackageId: ent.ParentPackageId,
		DefaultRole:     ent.DefaultRole,
		IsFavorite:      isFavorite,
		CreatedAt:       ent.CreatedAt,
		CreatedBy:       ent.CreatedBy,
	}
	if ent.Kind == view.KindLibrary {
		coordinates := coordinatesView(ent.Coordinates)
		result.Coordinates = &coordinates
		result.Language = view.Language(ent.Language)
		result.Repository = ent.Repository
		result.CoordinatesKey = ent.CoordinatesKey
	}
	return result
}

func MakeDashboardView(ent CatalogItemEntity, isFavorite bool) view.Dashboard {
	return view.Dashboard{
		DashboardId:     ent.Id,
		Alias:           ent.Alias,
		Name:            ent.Name,
		Description:     ent.Description,
		ParentPackageId: ent.ParentPackageId,
		DefaultRole:     ent.DefaultRole,
		IsFavorite:      isFavorite,
		CreatedAt:       ent.CreatedAt,
		CreatedBy:       ent.CreatedBy,
	}
}

type DashboardReleaseEntity struct {
	DashboardId  string         `pg:"dashboard_id"`
	Version      string         `pg:"version"`
	ChangeCounts map[string]int `pg:"change_counts,type:jsonb"`
}
