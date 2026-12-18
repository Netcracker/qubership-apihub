package service

import (
	"context"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/client"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

type listFixtures struct {
	client.ApihubClient
	repository.CatalogRepository

	visibility view.CallerPackageVisibility
	visErr     error
	called     bool
	got        view.CatalogListReq
}

func (f *listFixtures) GetCallerPackageVisibilityRoots(context.Context) (view.CallerPackageVisibility, error) {
	return f.visibility, f.visErr
}

func (f *listFixtures) GetExistingRoles(context.Context) (*view.PackageRoles, error) {
	return &view.PackageRoles{Roles: []view.PackageRole{
		{RoleId: "none"},
		{RoleId: "viewer", Permissions: []view.RolePermission{view.ReadPermission}},
		{RoleId: "editor", Permissions: []view.RolePermission{view.ReadPermission, view.ManageDraftVersionPermission}},
	}}, nil
}

func (f *listFixtures) List(_ context.Context, _ string, req view.CatalogListReq) ([]entity.CatalogItemWithFavoriteEntity, error) {
	f.called = true
	f.got = req
	return []entity.CatalogItemWithFavoriteEntity{}, nil
}

func newListService(f *listFixtures) CatalogItemService {
	return NewCatalogItemService(f, nil, nil, nil, NewSearchVisibilityService(f), NewAuthorizationService(f, nil))
}

func TestListCatalogItemsFiltersByRead(t *testing.T) {
	t.Run("system administrator sees every library", func(t *testing.T) {
		fixtures := &listFixtures{visErr: context.Canceled}
		_, err := newListService(fixtures).List(sysadminContext(), view.CatalogListReq{})
		if err != nil || !fixtures.called || !fixtures.got.ReadScope.Unrestricted {
			t.Fatalf("sysadmin: called %v scope %+v err=%v", fixtures.called, fixtures.got.ReadScope, err)
		}
	})

	t.Run("a caller sees readable parents and direct read roles", func(t *testing.T) {
		fixtures := &listFixtures{visibility: view.CallerPackageVisibility{Roots: []string{"ws"}}}
		_, err := newListService(fixtures).List(callerContext("alice"), view.CatalogListReq{})
		scope := fixtures.got.ReadScope
		if err != nil || !fixtures.called || scope.Unrestricted || scope.UserId != "alice" || len(scope.Roots) != 1 || scope.Roots[0] != "ws" {
			t.Fatalf("user: called %v scope %+v err=%v", fixtures.called, scope, err)
		}
		if len(scope.ReadRoleIds) != 2 || scope.ReadRoleIds[0] != "editor" || scope.ReadRoleIds[1] != "viewer" {
			t.Fatalf("read roles: %v", scope.ReadRoleIds)
		}
	})

	t.Run("an unrestricted portal answer skips the filter", func(t *testing.T) {
		fixtures := &listFixtures{visibility: view.CallerPackageVisibility{Unrestricted: true}}
		_, err := newListService(fixtures).List(callerContext("key"), view.CatalogListReq{})
		if err != nil || !fixtures.called || !fixtures.got.ReadScope.Unrestricted {
			t.Fatalf("unrestricted: called %v scope %+v err=%v", fixtures.called, fixtures.got.ReadScope, err)
		}
	})

	t.Run("a caller with no user id receives an empty page", func(t *testing.T) {
		fixtures := &listFixtures{}
		result, err := newListService(fixtures).List(context.Background(), view.CatalogListReq{})
		if err != nil || fixtures.called || result == nil || len(result.Items) != 0 {
			t.Fatalf("empty caller: called %v result %+v err=%v", fixtures.called, result, err)
		}
	})

	t.Run("an api key is limited to its package", func(t *testing.T) {
		fixtures := &listFixtures{visErr: context.Canceled}
		_, err := newListService(fixtures).List(apiKeyContext("QS.PKG", "viewer"), view.CatalogListReq{})
		scope := fixtures.got.ReadScope
		if err != nil || !fixtures.called || scope.Unrestricted || scope.UserId != "" || len(scope.Roots) != 1 || scope.Roots[0] != "QS.PKG" {
			t.Fatalf("scoped key: called %v scope %+v err=%v", fixtures.called, scope, err)
		}
		if len(scope.ReadRoleIds) != 0 {
			t.Fatalf("api key must not use direct roles: %v", scope.ReadRoleIds)
		}
	})

	t.Run("an api key that can read every package skips the filter", func(t *testing.T) {
		fixtures := &listFixtures{visErr: context.Canceled}
		_, err := newListService(fixtures).List(apiKeyContext(view.AllPackagesApikeyScope, "viewer"), view.CatalogListReq{})
		if err != nil || !fixtures.called || !fixtures.got.ReadScope.Unrestricted {
			t.Fatalf("unrestricted key: called %v scope %+v err=%v", fixtures.called, fixtures.got.ReadScope, err)
		}
	})

	t.Run("an api key with the system administrator role sees every library", func(t *testing.T) {
		fixtures := &listFixtures{visErr: context.Canceled}
		_, err := newListService(fixtures).List(apiKeyContext("QS.PKG", view.SysadmRole), view.CatalogListReq{})
		if err != nil || !fixtures.called || !fixtures.got.ReadScope.Unrestricted {
			t.Fatalf("sysadmin key: called %v scope %+v err=%v", fixtures.called, fixtures.got.ReadScope, err)
		}
	})

	t.Run("an api key without read receives an empty page", func(t *testing.T) {
		fixtures := &listFixtures{visErr: context.Canceled}
		result, err := newListService(fixtures).List(apiKeyContext(view.AllPackagesApikeyScope, "none"), view.CatalogListReq{})
		if err != nil || fixtures.called || result == nil || len(result.Items) != 0 {
			t.Fatalf("key without read: called %v result %+v err=%v", fixtures.called, result, err)
		}
	})

	t.Run("a portal failure is returned", func(t *testing.T) {
		fixtures := &listFixtures{visErr: context.Canceled}
		_, err := newListService(fixtures).List(callerContext("alice"), view.CatalogListReq{})
		if err == nil || fixtures.called {
			t.Fatalf("portal failure: called %v err=%v", fixtures.called, err)
		}
	})
}

type detailsListFixtures struct {
	listFixtures

	libraries []entity.CatalogItemWithFavoriteEntity
}

func (f *detailsListFixtures) List(_ context.Context, _ string, req view.CatalogListReq) ([]entity.CatalogItemWithFavoriteEntity, error) {
	f.called = true
	f.got = req
	return f.libraries, nil
}

type detailsVersionRepo struct {
	repository.LibraryVersionRepository

	releases       []entity.LibraryVersionEntity
	releasesCalled bool
	gotLibraryIds  []string
}

func (r *detailsVersionRepo) ListLatestReleases(_ context.Context, libraryIds []string) ([]entity.LibraryVersionEntity, error) {
	r.releasesCalled = true
	r.gotLibraryIds = append([]string(nil), libraryIds...)
	return r.releases, nil
}

type detailsComparisonRepo struct {
	repository.ComparisonRepository

	comparisons       []entity.LibraryVersionComparisonEntity
	comparisonsCalled bool
	gotKeys           []view.ComparisonKey
}

func (r *detailsComparisonRepo) ListByKeys(_ context.Context, keys []view.ComparisonKey) ([]entity.LibraryVersionComparisonEntity, error) {
	r.comparisonsCalled = true
	r.gotKeys = append([]view.ComparisonKey(nil), keys...)
	return r.comparisons, nil
}

func newDetailsListService(
	libraries *detailsListFixtures,
	versions *detailsVersionRepo,
	comparisons *detailsComparisonRepo,
) CatalogItemService {
	return NewCatalogItemService(libraries, nil, versions, comparisons, NewSearchVisibilityService(libraries), NewAuthorizationService(libraries, nil))
}

func TestListCatalogItemsLastReleaseVersionDetails(t *testing.T) {
	libraries := []entity.CatalogItemWithFavoriteEntity{
		{CatalogItemEntity: entity.CatalogItemEntity{Kind: view.KindLibrary, Id: "lib.with-summary"}, IsFavorite: false},
		{CatalogItemEntity: entity.CatalogItemEntity{Kind: view.KindLibrary, Id: "lib.version-only"}, IsFavorite: false},
		{CatalogItemEntity: entity.CatalogItemEntity{Kind: view.KindLibrary, Id: "lib.no-release"}, IsFavorite: false},
	}

	t.Run("flag false skips enrichment", func(t *testing.T) {
		librariesRepo := &detailsListFixtures{
			listFixtures: listFixtures{visibility: view.CallerPackageVisibility{Unrestricted: true}},
			libraries:    libraries,
		}
		versions := &detailsVersionRepo{}
		comparisons := &detailsComparisonRepo{}
		result, err := newDetailsListService(librariesRepo, versions, comparisons).List(callerContext("alice"), view.CatalogListReq{})
		if err != nil {
			t.Fatalf("list failed: %v", err)
		}
		if versions.releasesCalled || comparisons.comparisonsCalled {
			t.Fatalf("enrichment repos were called")
		}
		for _, library := range result.Items {
			if library.LastReleaseVersionDetails != nil {
				t.Fatalf("library %s has details %+v", library.CatalogItemId, library.LastReleaseVersionDetails)
			}
		}
	})

	t.Run("flag true attaches slim details", func(t *testing.T) {
		librariesRepo := &detailsListFixtures{
			listFixtures: listFixtures{visibility: view.CallerPackageVisibility{Unrestricted: true}},
			libraries:    libraries,
		}
		versions := &detailsVersionRepo{
			releases: []entity.LibraryVersionEntity{
				{LibraryId: "lib.with-summary", Version: "2.0.0", PreviousVersion: "1.0.0", Status: string(view.VersionStatusRelease)},
				{LibraryId: "lib.version-only", Version: "3.0.0", Status: string(view.VersionStatusRelease)},
			},
		}
		comparisons := &detailsComparisonRepo{
			comparisons: []entity.LibraryVersionComparisonEntity{
				{
					LibraryId:         "lib.with-summary",
					Version:           "2.0.0",
					PreviousLibraryId: "lib.with-summary",
					PreviousVersion:   "1.0.0",
					ChangeCounts:      map[string]int{"breaking": 2, "non-breaking": 4, "annotation": 1, "added": 3},
				},
			},
		}
		result, err := newDetailsListService(librariesRepo, versions, comparisons).List(callerContext("alice"), view.CatalogListReq{
			LastReleaseVersionDetails: true,
		})
		if err != nil {
			t.Fatalf("list failed: %v", err)
		}
		if !versions.releasesCalled || !comparisons.comparisonsCalled {
			t.Fatalf("enrichment repos were not called: releases=%v comparisons=%v", versions.releasesCalled, comparisons.comparisonsCalled)
		}
		if len(comparisons.gotKeys) != 1 || comparisons.gotKeys[0].PreviousVersion != "1.0.0" {
			t.Fatalf("comparison keys are %+v", comparisons.gotKeys)
		}

		byId := map[string]view.CatalogItem{}
		for _, library := range result.Items {
			byId[library.CatalogItemId] = library
		}

		withSummary := byId["lib.with-summary"].LastReleaseVersionDetails
		if withSummary == nil || withSummary.Version != "2.0.0" || withSummary.Summary == nil {
			t.Fatalf("with-summary details are %+v", withSummary)
		}
		if withSummary.Summary.Breaking != 2 || withSummary.Summary.NonBreaking != 4 || withSummary.Summary.Annotation != 1 {
			t.Fatalf("summary is %+v", withSummary.Summary)
		}

		versionOnly := byId["lib.version-only"].LastReleaseVersionDetails
		if versionOnly == nil || versionOnly.Version != "3.0.0" || versionOnly.Summary != nil {
			t.Fatalf("version-only details are %+v", versionOnly)
		}

		if byId["lib.no-release"].LastReleaseVersionDetails != nil {
			t.Fatalf("no-release unexpectedly has details %+v", byId["lib.no-release"].LastReleaseVersionDetails)
		}
	})
}
