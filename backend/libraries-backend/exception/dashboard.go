package exception

const (
	DashboardVersionNotFound        = "3410"
	DashboardVersionNotFoundMsg     = "Dashboard $dashboardId has no revision matching $version"
	CatalogItemReferenced           = "3411"
	CatalogItemReferencedMsg        = "A dashboard revision or pending publication references $catalogItemId"
	DashboardPublicationConflict    = "3412"
	DashboardPublicationConflictMsg = "Another publication has started or completed for this dashboard version"
	DashboardContentNotFound        = "3413"
	DashboardContentNotFoundMsg     = "This dashboard revision has no $content"
)
