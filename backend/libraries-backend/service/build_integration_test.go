package service

import (
	"bytes"
	"context"
	"errors"
	"net/http"
	"testing"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
	"github.com/go-pg/pg/v10"
)

func TestBuildQueueOwnershipPostgres(t *testing.T) {
	cp := dashboardTestDB(t)
	conn := cp.GetConnection()
	ctx := context.Background()
	_, err := conn.Exec(`
		INSERT INTO registry(id,type,base_url,created_at,created_by) VALUES ('central','nexus','https://example.org',now(),'root');
		INSERT INTO repository VALUES ('maven2','central');
		INSERT INTO catalog(id,kind,alias,name,parent_package_id,language,repository,coordinates,coordinates_key,created_at,created_by)
		VALUES ('lib-1','library','lib','Library','w','java','maven2','{"groupId":"a","artifactId":"b"}','a:b',now(),'root');`)
	if err != nil {
		t.Fatal(err)
	}
	builds := repository.NewBuildRepository(cp)
	svc := NewBuildService(builds, nil, nil, nil, nil)
	build := importBuild(nil)
	build.Status = string(view.StatusNotStarted)
	build.CreatedBy = "root"
	build.CreatedAt = time.Now()
	build.LastActive = build.CreatedAt
	if err := builds.Create(ctx, build); err != nil {
		t.Fatal(err)
	}

	const (
		keepaliveTimeout = time.Minute
		restartLimit     = 3
		firstBuilder     = "builder-1"
		secondBuilder    = "builder-2"
	)
	claim := func(ctx context.Context, builderId string) (*entity.BuildEntity, error) {
		return builds.FindAndTakeFreeBuild(ctx, builderId, keepaliveTimeout, restartLimit, true)
	}

	// A separate transaction holding the row lock must not block a poll or let it claim the row.
	err = conn.RunInTransaction(ctx, func(tx *pg.Tx) error {
		if _, err := tx.ExecContext(ctx, "SELECT build_id FROM build WHERE build_id = ? FOR NO KEY UPDATE", build.BuildId); err != nil {
			return err
		}
		pollCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
		defer cancel()
		got, err := claim(pollCtx, firstBuilder)
		if got != nil || err != nil {
			t.Errorf("poll of locked row returned %+v, %v", got, err)
		}
		return err
	})
	if err != nil {
		t.Fatal(err)
	}

	type outcome struct {
		build *entity.BuildEntity
		err   error
	}
	start := make(chan struct{})
	done := make(chan outcome, 2)
	for _, id := range []string{firstBuilder, secondBuilder} {
		go func() {
			<-start
			got, err := claim(ctx, id)
			done <- outcome{got, err}
		}()
	}
	close(start)
	a, b := <-done, <-done
	if a.err != nil || b.err != nil {
		t.Fatalf("concurrent polling failed: %v, %v", a.err, b.err)
	}
	if a.build == nil {
		a, b = b, a
	}
	if a.build == nil || b.build != nil || a.build.BuildId != build.BuildId {
		t.Fatalf("expected exactly one claim, got %+v and %+v", a.build, b.build)
	}
	owner := a.build
	other := firstBuilder
	if owner.BuilderId == firstBuilder {
		other = secondBuilder
	} else if owner.BuilderId != secondBuilder {
		t.Fatalf("unexpected owner %q", owner.BuilderId)
	}
	stored, err := builds.Get(ctx, build.BuildId, true)
	if err != nil || stored == nil || stored.BuilderId != owner.BuilderId || stored.Status != string(view.StatusRunning) {
		t.Fatalf("persisted assignment: %+v, %v", stored, err)
	}
	assertCatalogError(t, svc.PostStatus(ctx, build.BuildId, other, view.StatusRunning, nil, ""), http.StatusForbidden, exception.BuildNotOwned)
	if err := svc.PostStatus(ctx, build.BuildId, owner.BuilderId, view.StatusRunning, nil, ""); err != nil {
		t.Fatal(err)
	}
	if got, err := claim(ctx, other); got != nil || err != nil {
		t.Fatalf("poll after heartbeat returned %+v, %v", got, err)
	}

	// Expire the original assignment without sleeping. A status request may already hold its old snapshot.
	if _, err := conn.ExecContext(ctx, "UPDATE build SET last_active = now() - ?::interval WHERE build_id = ?", (2 * keepaliveTimeout).String(), build.BuildId); err != nil {
		t.Fatal(err)
	}
	newOwner, err := claim(ctx, other)
	if err != nil || newOwner == nil || newOwner.BuildId != build.BuildId ||
		newOwner.BuilderId != other || newOwner.RestartCount != owner.RestartCount+1 {
		t.Fatalf("reassignment: %+v, %v", newOwner, err)
	}
	current, err := builds.Get(ctx, build.BuildId, false)
	if err != nil || current == nil {
		t.Fatalf("read current assignment: %+v, %v", current, err)
	}
	data := makeZip(t, map[string]string{view.ResultReportEntry: emptyReport})
	result, err := readImportResult(*owner, data)
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name string
		run  func(entity.BuildEntity) error
	}{
		{"heartbeat", func(snapshot entity.BuildEntity) error { return builds.Heartbeat(ctx, snapshot) }},
		{"error", func(snapshot entity.BuildEntity) error {
			return builds.UpdateStatus(ctx, snapshot, view.StatusError, "stale error")
		}},
		{"import", func(snapshot entity.BuildEntity) error { return builds.PublishImport(ctx, snapshot, *result) }},
		{"dashboard", func(snapshot entity.BuildEntity) error {
			return builds.PublishDashboard(ctx, snapshot, repository.DashboardResult{})
		}},
		{"raw result", func(snapshot entity.BuildEntity) error { return builds.CompleteWithResult(ctx, snapshot, data) }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if err := tc.run(*owner); !errors.Is(err, repository.ErrBuildNotRunning) {
				t.Fatalf("stale owner: %v", err)
			}
			// Even when the builder ID matches, a request from an earlier attempt must not update the build.
			staleAttempt := *newOwner
			staleAttempt.RestartCount = owner.RestartCount
			if err := tc.run(staleAttempt); !errors.Is(err, repository.ErrBuildNotRunning) {
				t.Fatalf("stale attempt: %v", err)
			}
		})
	}
	assertCatalogError(t, svc.PostStatus(ctx, build.BuildId, owner.BuilderId, view.StatusComplete, data, ""), http.StatusForbidden, exception.BuildNotOwned)
	stored, err = builds.Get(ctx, build.BuildId, false)
	if err != nil || stored == nil || stored.Status != string(view.StatusRunning) ||
		stored.BuilderId != newOwner.BuilderId || stored.RestartCount != newOwner.RestartCount ||
		!stored.LastActive.Equal(current.LastActive) {
		t.Fatalf("assignment after stale callbacks: %+v, %v", stored, err)
	}
	if got, err := builds.GetResult(ctx, build.BuildId); got != nil || err != nil {
		t.Fatalf("stale callback stored result: %v, %v", got, err)
	}
	var count int
	if _, err := conn.QueryOne(pg.Scan(&count), "SELECT count(*) FROM library_version WHERE library_id = ?", build.CatalogItemId); err != nil || count != 0 {
		t.Fatalf("stale callback published %d versions: %v", count, err)
	}
	if err := svc.PostStatus(ctx, build.BuildId, newOwner.BuilderId, view.StatusComplete, data, ""); err != nil {
		t.Fatal(err)
	}
	if got, err := builds.GetResult(ctx, build.BuildId); err != nil || !bytes.Equal(got, data) {
		t.Fatalf("current owner result mismatch: %v", err)
	}
	assertCatalogError(t, svc.PostStatus(ctx, build.BuildId, newOwner.BuilderId, view.StatusComplete, data, ""), http.StatusConflict, exception.InvalidBuildStatus)
}
