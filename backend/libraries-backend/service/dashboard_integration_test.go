package service

import (
	"context"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/db"
	"github.com/go-pg/pg/v10"
	"github.com/google/uuid"
)

type testDatabase struct{ conn *pg.DB }

func (d testDatabase) GetConnection() *pg.DB { return d.conn }

func dashboardTestDB(t *testing.T) db.ConnectionProvider {
	t.Helper()
	cp := emptyTestDatabase(t)
	applyTestMigration(t, cp, "1_init.up.sql")
	return cp
}

func emptyTestDatabase(t *testing.T) db.ConnectionProvider {
	t.Helper()
	url := os.Getenv("LIBRARIES_TEST_DATABASE_URL")
	if url == "" {
		t.Skip("Set LIBRARIES_TEST_DATABASE_URL to run PostgreSQL integration tests")
	}
	opts, err := pg.ParseURL(url)
	if err != nil {
		t.Fatal(err)
	}
	schema := "catalog_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	opts.OnConnect = func(ctx context.Context, c *pg.Conn) error {
		_, err := c.ExecContext(ctx, "SET search_path TO ?", pg.Ident(schema))
		return err
	}
	conn := pg.Connect(opts)
	if _, err := conn.Exec("CREATE SCHEMA ?", pg.Ident(schema)); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if _, err := conn.Exec("DROP SCHEMA ? CASCADE", pg.Ident(schema)); err != nil {
			t.Error(err)
		}
		if err := conn.Close(); err != nil {
			t.Error(err)
		}
	})
	return testDatabase{conn}
}

func applyTestMigration(t *testing.T, cp db.ConnectionProvider, name string) {
	t.Helper()
	data, err := os.ReadFile("../resources/migrations/" + name)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = cp.GetConnection().Exec(strings.ReplaceAll(string(data), "public.", "")); err != nil {
		t.Fatal(err)
	}
}

func TestInitialCatalogSchema(t *testing.T) {
	cp := dashboardTestDB(t)
	conn := cp.GetConnection()
	_, err := conn.Exec(`
		INSERT INTO registry(id,type,base_url,created_at,created_by) VALUES ('central','nexus','https://example.org',now(),'root');
		INSERT INTO repository VALUES ('maven2','central');
		INSERT INTO catalog(id,kind,alias,name,parent_package_id,language,repository,coordinates,coordinates_key,created_at,created_by)
		VALUES ('w.lang','library','lang','Lang','w','java','maven2','{"groupId":"a","artifactId":"b"}','a:b',now(),'root');
		INSERT INTO library_version(library_id,version,status,created_at,created_by)
		VALUES ('w.lang','1','release',now(),'root'),('w.lang','2','release',now(),'root');
		INSERT INTO library_version_comparison(library_id,version,previous_library_id,previous_version,comparison_id,
			open_count,last_active,no_content) VALUES ('w.lang','2','w.lang','1','cmp',1,now(),false);
		INSERT INTO library_version_changes(comparison_id,change_id,class_id,kind,change_type,severity)
		VALUES ('cmp','x','a.Foo','class','removed','breaking');
		INSERT INTO catalog_item_favorite VALUES ('reader','w.lang');
		INSERT INTO catalog_item_member_role VALUES ('w.lang','reader','{viewer}',now(),'root');
		INSERT INTO catalog_item_search VALUES ('w.lang',to_tsvector('simple','lang'));
		INSERT INTO activity(id,event_type,catalog_item_id,date,user_id,principal_type)
		VALUES ('event','import_version','w.lang',now(),'root','user');
		INSERT INTO build(build_id,status,catalog_item_id,version,build_type,created_by)
		VALUES ('import','complete','w.lang','2','import','root');
		INSERT INTO build_result VALUES ('import','result');`)
	if err != nil {
		t.Fatal(err)
	}
	var count int
	_, err = conn.QueryOne(pg.Scan(&count), `
		SELECT count(*) FROM catalog c
		JOIN library_version v ON v.library_id=c.id
		JOIN library_version_comparison cmp USING (library_id,version)
		JOIN library_version_changes ch USING (comparison_id)
		JOIN catalog_item_favorite f ON f.catalog_item_id=c.id
		JOIN catalog_item_member_role m USING (catalog_item_id,user_id)
		JOIN catalog_item_search s USING (catalog_item_id)
		JOIN activity a USING (catalog_item_id)
		JOIN build b USING (catalog_item_id)
		JOIN build_result br USING (build_id)
		WHERE c.id='w.lang' AND c.kind='library' AND c.parent_package_id='w' AND c.alias='lang'
			AND cmp.previous_version='1' AND ch.change_id='x' AND m.roles='{viewer}' AND a.id='event'
			AND f.user_id='reader' AND s.search_vector @@ to_tsquery('simple','lang') AND br.data='result'`)
	if err != nil || count != 1 {
		t.Fatalf("joined library history: %d, %v", count, err)
	}
	for _, tc := range []struct {
		statement  string
		constraint string
	}{
		{"UPDATE catalog SET kind='dashboard'", "catalog_kind_fields"},
		{"UPDATE catalog SET language=NULL", "catalog_kind_fields"},
		{"UPDATE catalog SET kind='other'", "catalog_kind_fields"},
		{"UPDATE catalog SET coordinates_key=NULL", "catalog_kind_fields"},
		{"INSERT INTO catalog SELECT * FROM catalog", "pk_catalog"},
		{`INSERT INTO catalog (id,kind,alias,name,parent_package_id,language,repository,
			coordinates,coordinates_key,created_at,created_by)
			SELECT 'w.other',kind,'other',name,parent_package_id,language,repository,
				coordinates,coordinates_key,created_at,created_by FROM catalog`, "uq_library_repository_coordinates"},
	} {
		_, err := conn.Exec(tc.statement)
		if pgErr, ok := err.(pg.Error); !ok || pgErr.Field('n') != tc.constraint {
			t.Fatalf("expected %s for %q, got %v", tc.constraint, tc.statement, err)
		}
	}
	applyTestMigration(t, cp, "1_init.down.sql")
	if _, err := conn.QueryOne(pg.Scan(&count), `
		SELECT count(*) FROM information_schema.tables
		WHERE table_schema = current_schema() AND table_name NOT IN ('schema_migrations', 'stored_schema_migration')`); err != nil || count != 0 {
		t.Fatalf("remaining application tables after rollback: %d, %v", count, err)
	}
	applyTestMigration(t, cp, "1_init.up.sql")
}

func TestDashboardPublicationIsAtomic(t *testing.T) {
	cp := dashboardTestDB(t)
	conn := cp.GetConnection()
	_, err := conn.Exec(`
		INSERT INTO catalog(id,kind,alias,name,parent_package_id,created_at,created_by)
		VALUES ('w.orders','dashboard','orders','Orders','w',now(),'root'),
		       ('w.parent','dashboard','parent','Parent','w',now(),'root');`)
	if err != nil {
		t.Fatal(err)
	}
	ctx := sysadminContext()
	repo := repository.NewCatalogRepository(cp)
	auth := NewAuthorizationService(nil, nil)
	catalog := NewCatalogItemService(repo, nil, nil, nil, nil, auth)
	versions := NewDashboardVersionService(repository.NewDashboardRepository(cp), catalog, auth, nil)
	builds := repository.NewBuildRepository(cp)
	svc := NewBuildService(builds, nil, nil, catalog, auth)
	const id = "w.orders"
	const worker = "java"
	req := view.DashboardPublishReq{Version: "1.0", Status: view.VersionStatusRelease, References: []view.VersionReference{}}
	type outcome struct {
		response *view.LibraryVersionImportResp
		err      error
	}
	done := make(chan outcome, 2)
	for range 2 {
		go func() { resp, err := versions.Publish(ctx, id, req); done <- outcome{resp, err} }()
	}
	a, b := <-done, <-done
	if a.err != nil {
		a, b = b, a
	}
	if a.err != nil {
		t.Fatal(a.err)
	}
	assertCatalogError(t, b.err, http.StatusConflict, exception.DashboardPublicationConflict)
	claim := func(buildId string) {
		t.Helper()
		old, err := builds.FindAndTakeFreeBuild(ctx, "old", time.Minute, 3, false)
		if old != nil || err != nil {
			t.Fatalf("legacy worker got %+v: %v", old, err)
		}
		got, err := builds.FindAndTakeFreeBuild(ctx, worker, time.Minute, 3, true)
		if err != nil || got == nil || got.BuildId != buildId {
			t.Fatalf("worker got %+v: %v", got, err)
		}
	}
	claim(a.response.BuildId)
	good := makeZip(t, map[string]string{view.ResultReportEntry: `{"usage":{},"pairs":[{"id":"p0","changes":[]}],"diffs":[]}`})
	if err := svc.PostStatus(ctx, a.response.BuildId, worker, view.StatusComplete, good, ""); err != nil {
		t.Fatal(err)
	}
	assertCatalogError(t, svc.PostStatus(ctx, a.response.BuildId, worker, view.StatusComplete, good, ""), http.StatusConflict, exception.InvalidBuildStatus)
	parent := req
	parent.References = []view.VersionReference{{DashboardId: id, Version: "1.0"}}
	queued, err := versions.Publish(ctx, "w.parent", parent)
	if err != nil {
		t.Fatal(err)
	}
	assertCatalogError(t, versions.Delete(ctx, id, "1.0"), http.StatusConflict, exception.CatalogItemReferenced)
	claim(queued.BuildId)
	if _, err := conn.Exec(`ALTER TABLE build_result ADD CONSTRAINT test_failure CHECK (build_id <> ?)`, queued.BuildId); err != nil {
		t.Fatal(err)
	}
	if err := svc.PostStatus(ctx, queued.BuildId, worker, view.StatusComplete, good, ""); err == nil {
		t.Fatal("expected failure after writing the version and references")
	}
	var status string
	var count int
	if _, err := conn.QueryOne(pg.Scan(&status, &count), `
		SELECT status, (SELECT count(*) FROM dashboard_version WHERE dashboard_id='w.parent') +
			(SELECT count(*) FROM dashboard_reference) FROM build WHERE build_id=?`, queued.BuildId); err != nil || count != 0 || status != "error" {
		t.Fatalf("failed publication left %d rows, status %q: %v", count, status, err)
	}
	retry, err := versions.Publish(ctx, "w.parent", parent)
	if err != nil {
		t.Fatal(err)
	}
	claim(retry.BuildId)
	if err := svc.PostStatus(ctx, retry.BuildId, worker, view.StatusComplete, good, ""); err != nil {
		t.Fatal(err)
	}
	v, err := versions.Get(ctx, "w.parent", "1.0")
	if err != nil || v.Version != "1.0@1" {
		t.Fatalf("retry version %+v: %v", v, err)
	}
	assertCatalogError(t, versions.Delete(ctx, id, "1.0@1"), http.StatusConflict, exception.CatalogItemReferenced)
	req.References = []view.VersionReference{{DashboardId: "w.parent", Version: "1.0"}}
	_, err = versions.Publish(ctx, id, req)
	assertCatalogError(t, err, http.StatusBadRequest, exception.InvalidParameterValue)
}
