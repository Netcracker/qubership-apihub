package service

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"testing"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

type catalogPortal struct {
	listFixtures
}

func (p *catalogPortal) GetWorkspacePackageVisibilityRoots(context.Context, string) ([]string, error) {
	return p.visibility.Roots, nil
}

func assertCatalogError(t *testing.T, err error, status int, code string) {
	t.Helper()
	var custom *exception.CustomError
	if !errors.As(err, &custom) || custom.Status != status || custom.Code != code {
		t.Fatalf("got %v, want HTTP %d code %s", err, status, code)
	}
}

func TestCatalogListDescendantsPostgres(t *testing.T) {
	cp := dashboardTestDB(t)
	_, err := cp.GetConnection().Exec(`
		INSERT INTO registry(id,type,base_url,created_at,created_by) VALUES ('central','nexus','https://example.org',now(),'root');
		INSERT INTO repository(repository,registry_id) VALUES ('maven2','central');`)
	if err != nil {
		t.Fatal(err)
	}
	const parent = `w_%\`
	const nested = parent + ".group"
	const deep = nested + ".subgroup"
	const directId = parent + ".direct"
	const nestedId = nested + ".nested"
	const deepId = deep + ".deep"
	const dashboardId = nested + ".dashboard"
	const otherLanguageId = nested + ".other"
	admin := sysadminContext()
	repo := repository.NewCatalogRepository(cp)
	for _, fixture := range []struct {
		parent, alias, name, language string
	}{
		{parent, "direct", "A Target", "java"},
		{nested, "nested", "B Target", "java"},
		{deep, "deep", "C Other", "java"},
		{nested, "other", "D Target", "go"},
		{parent + "suffix", "collision", "E Target", "java"},
		{`wx%\.group`, "underscore", "F Target", "java"},
		{`w_x\.group`, "percent", "G Target", "java"},
		{`w_%.group`, "backslash", "H Target", "java"},
	} {
		item := entity.CatalogItemEntity{
			Id: fixture.parent + "." + fixture.alias, ParentPackageId: fixture.parent,
			Alias: fixture.alias, Name: fixture.name, Kind: view.KindLibrary,
			Language: fixture.language, Repository: "maven2", CoordinatesKey: "example:" + fixture.alias,
			Coordinates: map[string]interface{}{"groupId": "example", "artifactId": fixture.alias},
			DefaultRole: view.NoneRoleId, CreatedAt: time.Now(), CreatedBy: "root",
		}
		if err := repo.Create(admin, item); err != nil {
			t.Fatal(err)
		}
	}
	if err := repo.Create(admin, entity.CatalogItemEntity{
		Id: dashboardId, ParentPackageId: nested, Alias: "dashboard", Name: "I Dashboard",
		Kind: view.KindDashboard, DefaultRole: view.NoneRoleId, CreatedAt: time.Now(), CreatedBy: "root",
	}); err != nil {
		t.Fatal(err)
	}
	const releaseVersion = "1.0"
	_, err = cp.GetConnection().Exec(`
		INSERT INTO library_version(library_id,version,status,created_at,created_by)
		VALUES (?,?,'release',now(),'root')`, nestedId, releaseVersion)
	if err != nil {
		t.Fatal(err)
	}
	portal := &catalogPortal{}
	members := repository.NewMemberRepository(cp)
	catalog := NewCatalogItemService(repo, members, repository.NewLibraryVersionRepository(cp),
		repository.NewComparisonRepository(cp), NewSearchVisibilityService(portal), NewAuthorizationService(portal, members))
	tests := []struct {
		name string
		ctx  context.Context
		req  view.CatalogListReq
		want []string
	}{
		{"exact", admin, view.CatalogListReq{ParentPackageId: parent}, []string{directId}},
		{"all descendants", admin, view.CatalogListReq{ParentPackageId: parent, ShowAllDescendants: true},
			[]string{directId, nestedId, deepId, otherLanguageId, dashboardId}},
		{"nested root", admin, view.CatalogListReq{ParentPackageId: nested, ShowAllDescendants: true},
			[]string{nestedId, deepId, otherLanguageId, dashboardId}},
		{"no parent", admin, view.CatalogListReq{ShowAllDescendants: true, Kind: view.KindDashboard},
			[]string{dashboardId}},
		{"combined filters", admin, view.CatalogListReq{ParentPackageId: parent, ShowAllDescendants: true,
			Kind: view.KindLibrary, Language: view.LanguageJava, TextFilter: "target", LastReleaseVersionDetails: true},
			[]string{directId, nestedId}},
		{"page one", admin, view.CatalogListReq{ParentPackageId: parent, ShowAllDescendants: true,
			Kind: view.KindLibrary, Language: view.LanguageJava, Limit: 2}, []string{directId, nestedId}},
		{"page two", admin, view.CatalogListReq{ParentPackageId: parent, ShowAllDescendants: true,
			Kind: view.KindLibrary, Language: view.LanguageJava, Limit: 2, Page: 1}, []string{deepId}},
		{"restricted scope", apiKeyContext(nested, "viewer"), view.CatalogListReq{ParentPackageId: parent,
			ShowAllDescendants: true}, []string{nestedId, deepId, otherLanguageId, dashboardId}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			result, err := catalog.List(tt.ctx, tt.req)
			if err != nil {
				t.Fatal(err)
			}
			var ids []string
			for _, item := range result.Items {
				ids = append(ids, item.CatalogItemId)
				if tt.req.LastReleaseVersionDetails && item.CatalogItemId == nestedId {
					if item.LastReleaseVersionDetails == nil || item.LastReleaseVersionDetails.Version != releaseVersion {
						t.Fatalf("missing release details for %s: %+v", nestedId, item.LastReleaseVersionDetails)
					}
				}
			}
			if !slices.Equal(ids, tt.want) {
				t.Fatalf("got %v, want %v", ids, tt.want)
			}
		})
	}
}

func TestCatalogOperationsPostgres(t *testing.T) {
	cp := dashboardTestDB(t)
	db := cp.GetConnection()
	_, err := db.Exec(`
		INSERT INTO registry(id,type,base_url,created_at,created_by) VALUES ('central','nexus','https://example.org',now(),'root');
		INSERT INTO repository(repository,registry_id) VALUES ('maven2','central');`)
	if err != nil {
		t.Fatal(err)
	}
	portal := &catalogPortal{}
	repo := repository.NewCatalogRepository(cp)
	members := repository.NewMemberRepository(cp)
	authz := NewAuthorizationService(portal, members)
	visibility := NewSearchVisibilityService(portal)
	versions := repository.NewLibraryVersionRepository(cp)
	catalog := NewCatalogItemService(repo, members, versions, repository.NewComparisonRepository(cp), visibility, authz)
	activity := &recordingActivity{}
	memberService := NewMemberService(members, authz, portal, activity)
	dashboards := NewDashboardService(repo, authz, memberService, activity)
	libraries := NewLibraryService(repo, nil, nil, authz, memberService, activity)
	admin := sysadminContext()
	alice := callerContext("alice")
	const libId = "workspace.commons"
	const dashId = "workspace.orders"
	library := entity.CatalogItemEntity{
		Kind: view.KindLibrary, Id: libId, ParentPackageId: "workspace", Alias: "commons", Name: "Java Commons",
		Language: string(view.LanguageJava), Repository: "maven2", CoordinatesKey: "org.example:commons",
		Coordinates: map[string]interface{}{"groupId": "org.example", "artifactId": "commons"},
		DefaultRole: view.NoneRoleId, CreatedBy: "root", CreatedAt: time.Now(),
	}
	if err := repo.Create(admin, library); err != nil {
		t.Fatal(err)
	}
	dashboard, err := dashboards.Create(admin, view.DashboardCreateReq{Alias: "orders", Name: "Orders", Description: "Java service", ParentPackageId: "workspace"})
	if err != nil {
		t.Fatal(err)
	}
	if dashboard.DashboardId != dashId || dashboard.DefaultRole != "viewer" || dashboard.IsFavorite {
		t.Fatalf("created %+v", dashboard)
	}
	_, err = dashboards.Create(admin, view.DashboardCreateReq{Alias: "commons", Name: "Shadow", ParentPackageId: "workspace"})
	assertCatalogError(t, err, http.StatusConflict, exception.CatalogItemIdAlreadyExists)
	_, err = libraries.Get(admin, dashId)
	assertCatalogError(t, err, http.StatusNotFound, exception.LibraryNotFound)
	_, err = dashboards.Get(admin, libId)
	assertCatalogError(t, err, http.StatusNotFound, exception.DashboardNotFound)
	assertCatalogError(t, libraries.Delete(admin, dashId), http.StatusNotFound, exception.LibraryNotFound)
	assertCatalogError(t, dashboards.Delete(admin, libId), http.StatusNotFound, exception.DashboardNotFound)
	_, err = catalog.List(admin, view.CatalogListReq{Kind: "package"})
	assertCatalogError(t, err, http.StatusBadRequest, exception.InvalidParameterValue)
	checkList := func(ctx context.Context, req view.CatalogListReq, expected ...string) []view.CatalogItem {
		t.Helper()
		result, err := catalog.List(ctx, req)
		if err != nil {
			t.Fatal(err)
		}
		var ids []string
		for _, item := range result.Items {
			ids = append(ids, item.CatalogItemId)
		}
		if !slices.Equal(ids, expected) {
			t.Fatalf("query %+v: got %v, want %v", req, ids, expected)
		}
		return result.Items
	}
	all := checkList(admin, view.CatalogListReq{}, libId, dashId)
	if all[0].Kind != view.KindLibrary || all[0].Coordinates == nil || all[0].Coordinates.ArtifactId != "commons" || all[1].Kind != view.KindDashboard {
		t.Fatalf("catalog fields %+v", all)
	}
	encoded, err := json.Marshal(all[1])
	if err != nil {
		t.Fatal(err)
	}
	fields := map[string]any{}
	if err := json.Unmarshal(encoded, &fields); err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{"libraryId", "dashboardId", "coordinates", "coordinatesKey", "language", "repository"} {
		if _, ok := fields[key]; ok {
			t.Fatalf("dashboard includes %q: %s", key, encoded)
		}
	}
	checkList(admin, view.CatalogListReq{Limit: 1, Page: 1}, dashId)
	checkList(admin, view.CatalogListReq{Language: view.LanguageJava}, libId)
	checkList(admin, view.CatalogListReq{Repository: "maven2", Kind: view.KindDashboard})
	checkList(admin, view.CatalogListReq{Kind: view.KindLibrary}, libId)
	checkList(admin, view.CatalogListReq{TextFilter: "EXAMPLE"}, libId)
	checkList(admin, view.CatalogListReq{TextFilter: "service"}, dashId)
	checkList(alice, view.CatalogListReq{Limit: 1}, dashId)
	checkList(apiKeyContext("outside", "viewer"), view.CatalogListReq{})
	checkList(apiKeyContext("workspace", "viewer"), view.CatalogListReq{}, libId, dashId)
	checkList(apiKeyContext("workspace", view.NoneRoleId), view.CatalogListReq{})
	portal.visibility.Roots = []string{"workspace"}
	checkList(alice, view.CatalogListReq{}, libId, dashId)
	portal.visibility.Roots = nil

	checkSearch := func(workspace, term string, kind view.CatalogKind, count int) {
		t.Helper()
		result, err := catalog.Search(alice, view.CatalogSearchReq{Workspace: workspace, TextFilter: term, Kind: kind, Limit: 10})
		if err != nil {
			t.Fatal(err)
		}
		if len(result.Items) != count {
			t.Fatalf("search %s: got %+v, want %d items", term, result, count)
		}
	}
	checkSearch("workspace", "java", "", 1)
	checkSearch("other", "java", "", 0)
	checkSearch("workspace", "java", view.KindLibrary, 0)
	if err := members.AddRoles(admin, libId, "alice", []string{"viewer"}, "root"); err != nil {
		t.Fatal(err)
	}
	if err := members.AddRoles(admin, libId, "alice", []string{"editor", "viewer"}, "root"); err != nil {
		t.Fatal(err)
	}
	member, err := members.Get(admin, libId, "alice")
	if err != nil || member == nil || !slices.Equal(member.Roles, []string{"viewer", "editor"}) {
		t.Fatalf("roles %+v: %v", member, err)
	}
	checkList(alice, view.CatalogListReq{}, libId, dashId)
	checkSearch("workspace", "java", "", 2)
	checkSearch("workspace", "org.example", view.KindLibrary, 1)
	for _, id := range []string{libId, dashId} {
		if err := catalog.Favor(alice, id); err != nil {
			t.Fatal(err)
		}
		if err := catalog.Favor(alice, id); err != nil {
			t.Fatal(err)
		}
	}
	items := checkList(alice, view.CatalogListReq{OnlyFavorite: true}, libId, dashId)
	if !items[0].IsFavorite || !items[1].IsFavorite {
		t.Fatalf("missing favorite flags: %+v", items)
	}
	checkList(admin, view.CatalogListReq{OnlyFavorite: true})
	if err := catalog.Disfavor(alice, libId); err != nil {
		t.Fatal(err)
	}
	checkList(alice, view.CatalogListReq{OnlyFavorite: true}, dashId)
	newName := "Payments"
	saved, err := dashboards.Update(alice, dashId, view.DashboardUpdateReq{Name: &newName})
	if err != nil || !saved.IsFavorite || saved.Name != newName {
		t.Fatalf("updated %+v: %v", saved, err)
	}
	checkSearch("workspace", "payments", view.KindDashboard, 1)
	checkSearch("workspace", "orders", view.KindDashboard, 1)
	if len(activity.events) != 2 || activity.events[0].Type != view.ATETCreateDashboard || activity.events[1].Type != view.ATETPatchDashboardMeta {
		t.Fatalf("events %+v", activity.events)
	}
	events := repository.NewActivityRepository(cp)
	for _, event := range activity.events {
		row := entity.MakeActivityEntity(event)
		row.PrincipalType = string(view.PTUser)
		if err := events.Create(admin, &row); err != nil {
			t.Fatal(err)
		}
	}
	history := NewActivityService(events, repo, authz, visibility, nil)
	feed, err := history.GetActivityHistory(alice, view.ActivityHistoryReq{OnlyFavorite: true, Types: []string{view.ActivityGroupManagement}})
	if err != nil || len(feed.Events) != 2 || feed.Events[0].CatalogItemId != dashId || feed.Events[0].Kind != view.KindDashboard || feed.Events[0].CatalogItemName != newName {
		t.Fatalf("events %+v: %v", feed, err)
	}

	_, err = db.Exec(`
		INSERT INTO library_version(library_id,version,status,created_at,created_by)
		VALUES ('workspace.commons','1.0','release',now(),'root');
		INSERT INTO library_class_data(data_hash,data) VALUES ('hash','{}');
		INSERT INTO library_class(library_id,version,class_id,data_hash,kind,qualified_name)
		VALUES ('workspace.commons','1.0','org.example.ClassName','hash','class','org.example.ClassName');
		INSERT INTO library_class_search(library_id,version,class_id,search_vector)
		VALUES ('workspace.commons','1.0','org.example.ClassName',to_tsvector('simple','org example ClassName'));
		INSERT INTO build(build_id,status,catalog_item_id,version,build_type,created_by)
		VALUES ('build','complete','workspace.orders','2.0','publish-dashboard','root');
		INSERT INTO dashboard_version(dashboard_id,version,revision,status,dependencies,build_id,created_by)
		VALUES ('workspace.orders','2.0',3,'release','{workspace.commons}','build','root');
		INSERT INTO dashboard_reference(dashboard_id,version,revision,catalog_item_id,reference_version,ordinal)
		VALUES ('workspace.orders','2.0',3,'workspace.commons','1.0',0);
		INSERT INTO dashboard_version_comparison(dashboard_id,version,revision,comparison_id,change_counts)
		VALUES ('workspace.orders','2.0',3,'cmp','{"breaking":2}');`)
	if err != nil {
		t.Fatal(err)
	}
	search := NewSearchService(repository.NewLibraryContentRepository(cp), visibility, authz)
	checkClassSearch := func(ctx context.Context, workspace string, count int) {
		t.Helper()
		classes, err := search.SearchClasses(ctx, view.SearchClassesReq{Workspace: workspace, TextFilter: "ClassName", Limit: 10})
		if err != nil || len(classes.Classes) != count {
			t.Fatalf("class search in %s: got %+v, %v", workspace, classes, err)
		}
	}
	checkClassSearch(alice, "workspace", 1)
	checkClassSearch(admin, "other", 0)
	checkClassSearch(apiKeyContext("other", "viewer"), "workspace", 0)
	details := view.CatalogListReq{LastReleaseVersionDetails: true}
	items = checkList(alice, details, libId, dashId)
	if items[0].LastReleaseVersionDetails.Version != "1.0" || items[1].LastReleaseVersionDetails.Version != "2.0@3" ||
		items[1].LastReleaseVersionDetails.Summary.Breaking != 2 {
		t.Fatalf("release details %+v", items)
	}
	deps := []string{libId, dashId, libId}
	if err := catalog.CheckDependencies(alice, deps); err != nil {
		t.Fatal(err)
	}
	if err := catalog.CheckDependencies(apiKeyContext("workspace", "viewer"), deps); err != nil {
		t.Fatal(err)
	}
	assertCatalogError(t, catalog.CheckDependencies(apiKeyContext("outside", "viewer"), deps), http.StatusNotFound, exception.DashboardDependenciesNotVisible)
	assertCatalogError(t, catalog.CheckDependencies(apiKeyContext("workspace", view.NoneRoleId), deps), http.StatusForbidden, exception.InsufficientPrivileges)
	if err := members.Delete(admin, libId, "alice"); err != nil {
		t.Fatal(err)
	}
	assertCatalogError(t, catalog.CheckDependencies(alice, deps), http.StatusNotFound, exception.DashboardDependenciesNotVisible)
	checkClassSearch(alice, "workspace", 0)
	items = checkList(alice, details, dashId)
	if items[0].LastReleaseVersionDetails.Version != "2.0@3" || items[0].LastReleaseVersionDetails.Summary != nil {
		t.Fatal("dashboard summary exposed an unreadable library")
	}
	assertCatalogError(t, libraries.Delete(admin, libId), http.StatusConflict, exception.CatalogItemReferenced)
	assertCatalogError(t, versions.SoftDelete(admin, libId, "1.0", "root"), http.StatusConflict, exception.CatalogItemReferenced)
	if err := dashboards.Delete(admin, dashId); err != nil {
		t.Fatal(err)
	}
	if err := libraries.Delete(admin, libId); err != nil {
		t.Fatal(err)
	}
	checkList(admin, view.CatalogListReq{})
	checkSearch("workspace", "java", "", 0)
	if _, err := catalog.GetIncludingDeleted(admin, dashId); err != nil {
		t.Fatal(err)
	}
}

func (p *catalogPortal) GetPackageById(_ context.Context, _ string) (*view.SimplePackage, error) {
	return nil, nil
}

func TestCatalogPermissionChangesPostgres(t *testing.T) {
	cp := dashboardTestDB(t)
	portal := &catalogPortal{}
	repo := repository.NewCatalogRepository(cp)
	members := repository.NewMemberRepository(cp)
	authz := NewAuthorizationService(portal, members)
	visibility := NewSearchVisibilityService(portal)
	catalog := NewCatalogItemService(repo, members, nil, nil, visibility, authz)
	dashboards := NewDashboardService(repo, authz, NewMemberService(members, authz, portal, nil), nil)
	versions := NewDashboardVersionService(repository.NewDashboardRepository(cp), catalog, authz, nil)
	builds := NewBuildService(repository.NewBuildRepository(cp), nil, nil, catalog, authz)
	admin, alice := sysadminContext(), callerContext("alice")
	owner, err := dashboards.Create(admin, view.DashboardCreateReq{
		ParentPackageId: "ws", Alias: "application", Name: "Application", DefaultRole: view.NoneRoleId,
	})
	if err != nil {
		t.Fatal(err)
	}
	dependency, err := dashboards.Create(admin, view.DashboardCreateReq{
		ParentPackageId: "nested", Alias: "child", Name: "Child", DefaultRole: view.NoneRoleId,
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := cp.GetConnection().Exec(`
		INSERT INTO build(build_id,status,catalog_item_id,version,build_type,created_by,details,metadata)
		VALUES ('failed','error',?,'2.0','publish-dashboard','root','private failure',jsonb_build_object('dependencies',jsonb_build_array(?::text)));
	`, owner.DashboardId, dependency.DashboardId); err != nil {
		t.Fatal(err)
	}

	for _, id := range []string{"unknown", owner.DashboardId} {
		_, err := versions.Get(alice, id, "1")
		assertCatalogError(t, err, http.StatusNotFound, exception.DashboardNotFound)
	}
	for _, id := range []string{"unknown", "failed"} {
		_, err := builds.GetStatus(alice, id)
		assertCatalogError(t, err, http.StatusNotFound, exception.BuildNotFound)
	}
	_, err = builds.GetStatus(apiKeyContext("outside", "viewer"), "failed")
	assertCatalogError(t, err, http.StatusNotFound, exception.BuildNotFound)
	_, err = builds.GetStatus(apiKeyContext("ws", "viewer"), "failed")
	assertCatalogError(t, err, http.StatusNotFound, exception.DashboardDependenciesNotVisible)
	_, err = builds.GetStatus(apiKeyContext("ws", view.NoneRoleId), "failed")
	assertCatalogError(t, err, http.StatusForbidden, exception.InsufficientPrivileges)
	role := "viewer"
	if _, err := dashboards.Update(admin, owner.DashboardId, view.DashboardUpdateReq{DefaultRole: &role}); err != nil {
		t.Fatal(err)
	}
	_, err = builds.GetStatus(alice, "failed")
	assertCatalogError(t, err, http.StatusNotFound, exception.DashboardDependenciesNotVisible)
	if err := members.AddRoles(admin, dependency.DashboardId, "alice", []string{"viewer"}, "root"); err != nil {
		t.Fatal(err)
	}
	status, err := builds.GetStatus(alice, "failed")
	if err != nil || status.Message != "private failure" || status.DashboardId != owner.DashboardId || status.LibraryId != "" {
		t.Fatalf("dashboard status %+v: %v", status, err)
	}
	role = view.NoneRoleId
	if _, err := dashboards.Update(admin, owner.DashboardId, view.DashboardUpdateReq{DefaultRole: &role}); err != nil {
		t.Fatal(err)
	}
	_, err = builds.GetStatus(alice, "failed")
	assertCatalogError(t, err, http.StatusNotFound, exception.BuildNotFound)
}
