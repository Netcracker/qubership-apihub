package service

import (
	"context"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/client"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

type recordingActivity struct {
	events []view.ActivityEvent
}

func (r *recordingActivity) TrackEvent(_ context.Context, event view.ActivityEvent) {
	r.events = append(r.events, event)
}

func (r *recordingActivity) GetActivityHistory(context.Context, view.ActivityHistoryReq) (*view.ActivityHistory, error) {
	return nil, nil
}

func (r *recordingActivity) GetLibraryActivity(context.Context, string, view.ActivityHistoryReq) (*view.ActivityHistory, error) {
	return nil, nil
}

type activityRepoFake struct {
	repository.ActivityRepository
	rows       []entity.EnrichedActivityEntity
	applyScope bool
	libraryId  string
	types      []string
}

func (f *activityRepoFake) List(_ context.Context, _ string, _ view.LibraryReadScope, applyScope bool, req view.ActivityHistoryReq) ([]entity.EnrichedActivityEntity, error) {
	f.applyScope = applyScope
	f.libraryId = req.LibraryId
	f.types = req.Types
	return f.rows, nil
}

type activityLibraryRepo struct {
	repository.LibraryRepository
	library *entity.LibraryEntity
}

func (r activityLibraryRepo) GetIncludingDeleted(context.Context, string) (*entity.LibraryEntity, error) {
	return r.library, nil
}

type activityUserStub struct {
	client.ApihubClient
	user *view.User
}

func (s activityUserStub) GetUserById(context.Context, string) (*view.User, error) {
	return s.user, nil
}

func TestEventTypesForGroupsRejectsAnUnknownGroup(t *testing.T) {
	_, unknown := view.EventTypesForGroups([]string{view.ActivityGroupMembers, "packages"})
	if unknown != "packages" {
		t.Fatalf("unknown = %q", unknown)
	}
	types, unknown := view.EventTypesForGroups([]string{view.ActivityGroupNewVersion, view.ActivityGroupVersion})
	if unknown != "" || len(types) != 3 || types[0] != string(view.ATETImportVersion) {
		t.Fatalf("types = %v, unknown = %q", types, unknown)
	}
}

func TestGetActivityHistoryIsEmptyWithoutReadAccess(t *testing.T) {
	repo := &activityRepoFake{}
	svc := NewActivityService(repo, nil, nil, nil, nil)
	history, err := svc.GetActivityHistory(context.Background(), view.ActivityHistoryReq{})
	if err != nil {
		t.Fatal(err)
	}
	if len(history.Events) != 0 || repo.libraryId != "" {
		t.Fatalf("events = %d, repo called with library %q", len(history.Events), repo.libraryId)
	}
}

func TestGetActivityHistoryFormatsAVersionPatch(t *testing.T) {
	repo := &activityRepoFake{rows: []entity.EnrichedActivityEntity{{
		ActivityEntity: entity.ActivityEntity{
			Type:          string(view.ATETPatchVersionMeta),
			LibraryId:     "lib",
			UserId:        "ada",
			UserName:      "Ada",
			PrincipalType: string(view.PTUser),
			Params: map[string]interface{}{
				"version":          "1.0.0",
				"versionMeta":      []interface{}{"status", "labels"},
				"oldStatus":        "draft",
				"newStatus":        "release",
				"oldVersionLabels": []interface{}{"old"},
				"newVersionLabels": []interface{}{"lts"},
			},
		},
		LibraryName: "Commons Lang",
	}}}
	svc := activityServiceImpl{repo: repo}
	history, err := svc.GetActivityHistory(sysadminContext(), view.ActivityHistoryReq{Types: []string{view.ActivityGroupVersion}})
	if err != nil {
		t.Fatal(err)
	}
	if !repo.applyScope {
		t.Fatal("the feed did not apply the read scope")
	}
	if len(repo.types) != 2 {
		t.Fatalf("filter types = %v", repo.types)
	}
	item := history.Events[0]
	meta := item.Params["versionMeta"].([]string)
	if item.LibraryName != "Commons Lang" || item.Principal.Name != "Ada" || meta[0] != "status from 'draft' to 'release'" || meta[1] != "labels from [old] to [lts]" {
		t.Fatalf("item = %+v", item)
	}
}

func TestGetLibraryActivityReportsAMissingLibrary(t *testing.T) {
	svc := activityServiceImpl{libraries: activityLibraryRepo{}}
	_, err := svc.GetLibraryActivity(context.Background(), "missing", view.ActivityHistoryReq{})
	customErr, ok := err.(*exception.CustomError)
	if !ok || customErr.Code != exception.LibraryNotFound {
		t.Fatalf("got %v", err)
	}
}

func TestFillPrincipalReadsTheUser(t *testing.T) {
	svc := activityServiceImpl{users: activityUserStub{user: &view.User{Id: "ada", Name: "Ada", Email: "ada@example.com"}}}
	ent := entity.ActivityEntity{UserId: "ada"}
	svc.fillPrincipal(callerContext("ada"), &ent)
	if ent.PrincipalType != string(view.PTUser) || ent.UserName != "Ada" || ent.UserEmail != "ada@example.com" {
		t.Fatalf("principal = %+v", ent)
	}
}
