package entity

import (
	"time"
)

type CatalogMemberRoleEntity struct {
	tableName struct{} `pg:"catalog_item_member_role,alias:catalog_item_member_role"`

	CatalogItemId string     `pg:"catalog_item_id,pk,type:varchar"`
	UserId        string     `pg:"user_id,pk,type:varchar"`
	Roles         []string   `pg:"roles,type:varchar[],array"`
	CreatedAt     time.Time  `pg:"created_at,type:timestamp without time zone,notnull"`
	CreatedBy     string     `pg:"created_by,type:varchar,notnull"`
	UpdatedAt     *time.Time `pg:"updated_at,type:timestamp without time zone"`
	UpdatedBy     string     `pg:"updated_by,type:varchar"`
}

type CatalogFavoriteEntity struct {
	tableName struct{} `pg:"catalog_item_favorite,alias:catalog_item_favorite"`

	UserId        string `pg:"user_id,pk,type:varchar"`
	CatalogItemId string `pg:"catalog_item_id,pk,type:varchar"`
}
