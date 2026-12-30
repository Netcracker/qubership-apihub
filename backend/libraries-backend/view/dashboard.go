package view

import "time"

type DashboardCreateReq struct {
	Alias           string `json:"alias"`
	Name            string `json:"name"`
	Description     string `json:"description,omitempty"`
	ParentPackageId string `json:"parentPackageId"`
	DefaultRole     string `json:"defaultRole,omitempty"`
}

type DashboardUpdateReq = CatalogUpdateReq

type Dashboard struct {
	DashboardId     string    `json:"dashboardId"`
	Alias           string    `json:"alias"`
	Name            string    `json:"name"`
	Description     string    `json:"description,omitempty"`
	ParentPackageId string    `json:"parentPackageId"`
	DefaultRole     string    `json:"defaultRole"`
	IsFavorite      bool      `json:"isFavorite"`
	CreatedAt       time.Time `json:"createdAt"`
	CreatedBy       string    `json:"createdBy"`
	Permissions     []string  `json:"permissions,omitempty"`
}

func (d Dashboard) CatalogItem() CatalogItem {
	return CatalogItem{
		CatalogItemId:   d.DashboardId,
		Kind:            KindDashboard,
		ParentPackageId: d.ParentPackageId,
		DefaultRole:     d.DefaultRole,
	}
}
