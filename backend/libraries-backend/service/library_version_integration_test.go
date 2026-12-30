package service

import (
	"context"
	"slices"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

func TestListLibraryVersionsPostgres(t *testing.T) {
	cp := dashboardTestDB(t)
	_, err := cp.GetConnection().Exec(`
		INSERT INTO registry(id,type,base_url,created_at,created_by) VALUES ('central','nexus','https://example.org',now(),'root');
		INSERT INTO repository VALUES ('maven2','central');
		INSERT INTO catalog(id,kind,alias,name,parent_package_id,language,repository,coordinates,coordinates_key,created_at,created_by)
		VALUES ('w.lib','library','lib','Library','w','java','maven2','{"groupId":"a","artifactId":"b"}','a:b',now(),'root'),
			('w.other','library','other','Other','w','java','maven2','{"groupId":"a","artifactId":"c"}','a:c',now(),'root');
		INSERT INTO library_version(library_id,version,status,labels,created_at,created_by,deleted_at)
		VALUES
			('w.lib','1.0','release',ARRAY['Stable'], '2026-01-03','',NULL),
			('w.lib','2.0','release',NULL,'2026-01-01','',NULL),
			('w.lib','3.0','draft',ARRAY['Stable Candidate'],'2026-01-04','',NULL),
			('w.lib','4.0','draft',ARRAY['a%b_c!d' || chr(92) || 'e'],'2026-01-04','',NULL),
			('w.lib','6.0','release',ARRAY['Stable'],'2026-01-05','',now()),
			('w.other','7.0','release',ARRAY['Stable'],'2026-01-05','',NULL)`)
	if err != nil {
		t.Fatal(err)
	}
	svc := NewLibraryVersionService(repository.NewLibraryVersionRepository(cp), nil, nil, nil, nil, nil)
	tests := []struct {
		name string
		req  view.LibraryVersionListReq
		want []string
	}{
		{"default dates", view.LibraryVersionListReq{Limit: 100}, []string{"3.0", "4.0", "1.0", "2.0"}},
		{"ascending dates", view.LibraryVersionListReq{Limit: 100, SortOrder: view.VersionSortOrderAsc}, []string{"2.0", "1.0", "3.0", "4.0"}},
		{"ascending versions", view.LibraryVersionListReq{Limit: 100, SortBy: view.VersionSortByVersion, SortOrder: view.VersionSortOrderAsc}, []string{"1.0", "2.0", "3.0", "4.0"}},
		{"release page one", view.LibraryVersionListReq{Limit: 1, Status: []view.VersionStatus{view.VersionStatusRelease}, SortBy: view.VersionSortByVersion}, []string{"2.0"}},
		{"release page two", view.LibraryVersionListReq{Limit: 1, Page: 1, Status: []view.VersionStatus{view.VersionStatusRelease}, SortBy: view.VersionSortByVersion}, []string{"1.0"}},
		{"draft date tie", view.LibraryVersionListReq{Limit: 1, Page: 1, Status: []view.VersionStatus{view.VersionStatusDraft}}, []string{"4.0"}},
		{"label search", view.LibraryVersionListReq{Limit: 100, TextFilter: "STABLE"}, []string{"3.0", "1.0"}},
		{"combined filter", view.LibraryVersionListReq{Limit: 1, TextFilter: "STABLE", Status: []view.VersionStatus{view.VersionStatusRelease}}, []string{"1.0"}},
		{"version search", view.LibraryVersionListReq{Limit: 100, TextFilter: "2.0"}, []string{"2.0"}},
		{"literal percent", view.LibraryVersionListReq{Limit: 100, TextFilter: "%"}, []string{"4.0"}},
		{"literal underscore", view.LibraryVersionListReq{Limit: 100, TextFilter: "_"}, []string{"4.0"}},
		{"literal escape", view.LibraryVersionListReq{Limit: 100, TextFilter: "!"}, []string{"4.0"}},
		{"literal backslash", view.LibraryVersionListReq{Limit: 100, TextFilter: "\\"}, []string{"4.0"}},
		{"no matches", view.LibraryVersionListReq{Limit: 100, TextFilter: "missing"}, nil},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			result, err := svc.List(context.Background(), "w.lib", tt.req)
			if err != nil {
				t.Fatal(err)
			}
			var got []string
			for _, version := range result.Versions {
				got = append(got, version.Version)
			}
			if !slices.Equal(got, tt.want) {
				t.Fatalf("got %v, want %v", got, tt.want)
			}
		})
	}
}
