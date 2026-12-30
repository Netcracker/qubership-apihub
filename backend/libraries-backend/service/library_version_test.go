package service

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"reflect"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/client"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
	"github.com/go-pg/pg/v10"
)

type versionCreatorRepository struct {
	repository.LibraryVersionRepository
	versions []entity.LibraryVersionEntity
}

func (r versionCreatorRepository) Get(_ context.Context, _, version string) (*entity.LibraryVersionEntity, error) {
	for _, entity := range r.versions {
		if entity.Version == version {
			return &entity, nil
		}
	}
	return nil, nil
}

func (r versionCreatorRepository) List(context.Context, string, view.LibraryVersionListReq) ([]entity.LibraryVersionEntity, error) {
	return r.versions, nil
}

type versionCreatorApihubClient struct {
	client.ApihubClient
	users       map[string]*view.User
	apiKeys     map[string]*view.ApihubApiKeyView
	userCalls   []string
	apiKeyCalls []string
}

func (c *versionCreatorApihubClient) GetUserById(ctx context.Context, userId string) (*view.User, error) {
	if !secctx.IsSystem(ctx) {
		return nil, errors.New("expected system API key context")
	}
	c.userCalls = append(c.userCalls, userId)
	return c.users[userId], nil
}

func (c *versionCreatorApihubClient) GetApiKeyById(ctx context.Context, apiKeyId string) (*view.ApihubApiKeyView, error) {
	if !secctx.IsSystem(ctx) {
		return nil, errors.New("expected system API key context")
	}
	c.apiKeyCalls = append(c.apiKeyCalls, apiKeyId)
	return c.apiKeys[apiKeyId], nil
}

func TestGetAndListResolveVersionCreatorPrincipals(t *testing.T) {
	versions := []entity.LibraryVersionEntity{
		{LibraryId: "library-1", Version: "1.0.0", CreatedBy: "user-1"},
		{LibraryId: "library-1", Version: "2.0.0", CreatedBy: "key-1"},
		{LibraryId: "library-1", Version: "3.0.0", CreatedBy: "key-1"},
	}
	client := &versionCreatorApihubClient{
		users: map[string]*view.User{
			"user-1": {Id: "user-1", Name: "Ada", Email: "ada@example.com", AvatarUrl: "ada.png"},
		},
		apiKeys: map[string]*view.ApihubApiKeyView{
			"key-1": {Id: "key-1", Name: "Build publisher"},
		},
	}
	service := libraryVersionServiceImpl{
		libraryVersionRepository: versionCreatorRepository{versions: versions},
		apihubClient:             client,
	}

	got, err := service.Get(context.Background(), "library-1", "1.0.0")
	if err != nil {
		t.Fatalf("Get() error = %v", err)
	}
	if got.CreatedBy != (view.LibraryVersionPrincipal{
		Type: "user", Id: "user-1", Name: "Ada", Email: "ada@example.com", AvatarUrl: "ada.png",
	}) {
		t.Errorf("Get() createdBy = %+v, want the resolved user", got.CreatedBy)
	}
	gotApiKeyVersion, err := service.Get(context.Background(), "library-1", "2.0.0")
	if err != nil {
		t.Fatalf("Get() for API key version error = %v", err)
	}
	wantApiKeyPrincipal := view.LibraryVersionPrincipal{Type: "apiKey", Id: "key-1", Name: "Build publisher"}
	if gotApiKeyVersion.CreatedBy != wantApiKeyPrincipal {
		t.Errorf("Get() API key createdBy = %+v, want %+v", gotApiKeyVersion.CreatedBy, wantApiKeyPrincipal)
	}

	client.apiKeyCalls = nil
	gotList, err := service.List(context.Background(), "library-1", view.LibraryVersionListReq{})
	if err != nil {
		t.Fatalf("List() error = %v", err)
	}
	if len(gotList.Versions) != 3 {
		t.Fatalf("List() returned %d versions, want 3", len(gotList.Versions))
	}
	if gotList.Versions[1].CreatedBy != wantApiKeyPrincipal || gotList.Versions[2].CreatedBy != wantApiKeyPrincipal {
		t.Errorf("API key creators = %+v, %+v; want %+v", gotList.Versions[1].CreatedBy, gotList.Versions[2].CreatedBy, wantApiKeyPrincipal)
	}
	if len(client.apiKeyCalls) != 1 || client.apiKeyCalls[0] != "key-1" {
		t.Errorf("API key lookups = %v, want one lookup for repeated creator", client.apiKeyCalls)
	}
}

func TestFilterAvailableVersions(t *testing.T) {
	registry := []string{"1.0.0", "1.1.0", "1.2.0-RC1", "1.2.0", "2.0.0"}
	tests := []struct {
		name       string
		imported   []string
		textFilter string
		want       []string
	}{
		{
			name:     "imported versions are dropped and the newest comes first",
			imported: []string{"1.1.0", "2.0.0"},
			want:     []string{"1.2.0", "1.2.0-RC1", "1.0.0"},
		},
		{
			name:       "text filter is case-insensitive",
			textFilter: "rc",
			want:       []string{"1.2.0-RC1"},
		},
		{
			name:     "everything imported",
			imported: registry,
			want:     []string{},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := filterAvailableVersions(registry, tt.imported, tt.textFilter)
			if !reflect.DeepEqual(got, tt.want) {
				t.Errorf("got %v, want %v", got, tt.want)
			}
		})
	}
}

func TestPaginate(t *testing.T) {
	items := []string{"a", "b", "c"}
	if got := paginate(items, 2, 1); !reflect.DeepEqual(got, []string{"c"}) {
		t.Errorf("got %v, want [c]", got)
	}
	if got := paginate(items, 2, 2); len(got) != 0 {
		t.Errorf("got %v, want empty", got)
	}
}

// previousVersionRepository answers Get from fixed versions and fails every other call.
type previousVersionRepository struct {
	repository.LibraryVersionRepository
	versions map[string]entity.LibraryVersionEntity
}

func (r previousVersionRepository) Get(_ context.Context, _, version string) (*entity.LibraryVersionEntity, error) {
	if ent, ok := r.versions[version]; ok {
		return &ent, nil
	}
	return nil, nil
}

func TestResolvePreviousVersion(t *testing.T) {
	repo := previousVersionRepository{
		versions: map[string]entity.LibraryVersionEntity{
			"1.0.0": {Version: "1.0.0", Status: string(view.VersionStatusRelease)},
			"1.1.0": {Version: "1.1.0", Status: string(view.VersionStatusDraft)},
		},
	}
	service := libraryVersionServiceImpl{libraryVersionRepository: repo}

	tests := []struct {
		name     string
		req      view.LibraryVersionImportReq
		want     string
		wantCode string
	}{
		{
			name: "an empty previous version skips the comparison",
			req:  view.LibraryVersionImportReq{Version: "2.0.0"},
			want: "",
		},
		{
			name: "the named version, whatever its status",
			req:  view.LibraryVersionImportReq{Version: "2.0.0", PreviousVersion: "1.1.0"},
			want: "1.1.0",
		},
		{
			name:     "a version the library does not have",
			req:      view.LibraryVersionImportReq{Version: "2.0.0", PreviousVersion: "0.9.0"},
			wantCode: exception.PreviousVersionNotFound,
		},
		{
			name:     "the imported version itself",
			req:      view.LibraryVersionImportReq{Version: "2.0.0", PreviousVersion: "2.0.0"},
			wantCode: exception.InvalidParameterValue,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := service.resolvePreviousVersion(context.Background(), "lib", tt.req)
			if tt.wantCode == "" {
				if err != nil {
					t.Fatalf("unexpected error: %v", err)
				}
				if got != tt.want {
					t.Errorf("got %q, want %q", got, tt.want)
				}
				return
			}
			var customErr *exception.CustomError
			if !errors.As(err, &customErr) {
				t.Fatalf("got %v, want a CustomError with code %s", err, tt.wantCode)
			}
			if customErr.Code != tt.wantCode || customErr.Status != http.StatusBadRequest {
				t.Errorf("got code %s status %d, want code %s status %d", customErr.Code, customErr.Status, tt.wantCode, http.StatusBadRequest)
			}
		})
	}
}

func TestImportRejectsVersionStatus(t *testing.T) {
	service := libraryVersionServiceImpl{}
	library := view.Library{LibraryId: "lib", Language: view.LanguageJava}
	tests := []struct {
		name     string
		status   view.VersionStatus
		wantCode string
	}{
		{name: "missing", wantCode: exception.RequiredParamsMissing},
		{name: "unknown", status: "archived", wantCode: exception.InvalidParameterValue},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := service.Import(context.Background(), library, view.LibraryVersionImportReq{
				Version: "1.0.0",
				Status:  tt.status,
			})
			var customErr *exception.CustomError
			if !errors.As(err, &customErr) {
				t.Fatalf("got %v, want a CustomError with code %s", err, tt.wantCode)
			}
			if customErr.Code != tt.wantCode || customErr.Status != http.StatusBadRequest {
				t.Errorf("got code %s status %d, want code %s status %d", customErr.Code, customErr.Status, tt.wantCode, http.StatusBadRequest)
			}
		})
	}
}

type patchVersionRepository struct {
	repository.LibraryVersionRepository
	ent     *entity.LibraryVersionEntity
	status  *view.VersionStatus
	labels  *[]string
	deleted bool
}

func (r *patchVersionRepository) Get(_ context.Context, _, _ string) (*entity.LibraryVersionEntity, error) {
	if r.ent == nil {
		return nil, nil
	}
	copy := *r.ent
	return &copy, nil
}

func (r *patchVersionRepository) SoftDelete(_ context.Context, _, _, _ string) error {
	if r.ent == nil {
		return pg.ErrNoRows
	}
	r.deleted = true
	return nil
}

func (r *patchVersionRepository) Patch(_ context.Context, _, _ string, status *view.VersionStatus, labels *[]string) (*entity.LibraryVersionEntity, error) {
	if r.ent == nil {
		return nil, pg.ErrNoRows
	}
	r.status = status
	r.labels = labels
	updated := *r.ent
	if status != nil {
		updated.Status = string(*status)
	}
	if labels != nil {
		updated.Labels = *labels
	}
	return &updated, nil
}

func TestPatchVersion(t *testing.T) {
	release := view.VersionStatusRelease
	labels := []string{"lts"}
	repo := &patchVersionRepository{
		ent: &entity.LibraryVersionEntity{
			LibraryId: "lib",
			Version:   "1.0.0",
			Status:    string(view.VersionStatusDraft),
			Labels:    []string{"old"},
		},
	}
	svc := libraryVersionServiceImpl{libraryVersionRepository: repo}

	got, err := svc.Patch(context.Background(), "lib", "1.0.0", view.LibraryVersionPatchReq{
		Status: &release,
		Labels: &labels,
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if got.Status != release || !reflect.DeepEqual(got.Labels, labels) {
		t.Errorf("got status %s labels %v, want %s %v", got.Status, got.Labels, release, labels)
	}
	if repo.status == nil || *repo.status != release || !reflect.DeepEqual(*repo.labels, labels) {
		t.Errorf("repository received status %v labels %v", repo.status, repo.labels)
	}
}

func TestPatchAndDeleteVersionRecordActivity(t *testing.T) {
	release := view.VersionStatusRelease
	labels := []string{"lts"}
	repo := &patchVersionRepository{
		ent: &entity.LibraryVersionEntity{
			LibraryId: "lib",
			Version:   "1.0.0",
			Status:    string(view.VersionStatusDraft),
			Labels:    []string{"old"},
		},
	}
	activity := &recordingActivity{}
	svc := libraryVersionServiceImpl{libraryVersionRepository: repo, activity: activity}

	if _, err := svc.Patch(callerContext("ada"), "lib", "1.0.0", view.LibraryVersionPatchReq{
		Status: &release,
		Labels: &labels,
	}); err != nil {
		t.Fatal(err)
	}
	if err := svc.Delete(callerContext("ada"), "lib", "1.0.0"); err != nil {
		t.Fatal(err)
	}
	if len(activity.events) != 2 || !repo.deleted {
		t.Fatalf("events = %d, deleted = %v", len(activity.events), repo.deleted)
	}
	if activity.events[0].Type != view.ATETPatchVersionMeta || activity.events[1].Type != view.ATETDeleteVersion {
		t.Fatalf("types = %s, %s", activity.events[0].Type, activity.events[1].Type)
	}
	meta := activity.events[0].Params["versionMeta"].([]string)
	if len(meta) != 2 || meta[0] != "status" || meta[1] != "labels" || activity.events[1].Params["status"] != string(view.VersionStatusDraft) {
		t.Fatalf("params = %+v and %+v", activity.events[0].Params, activity.events[1].Params)
	}
}

func TestPatchVersionRejects(t *testing.T) {
	archived := view.VersionStatus("archived")
	tests := []struct {
		name     string
		repo     *patchVersionRepository
		req      view.LibraryVersionPatchReq
		wantCode string
		wantHTTP int
	}{
		{
			name:     "neither field",
			repo:     &patchVersionRepository{ent: &entity.LibraryVersionEntity{}},
			wantCode: exception.BadRequestBody,
			wantHTTP: http.StatusBadRequest,
		},
		{
			name:     "unknown status",
			repo:     &patchVersionRepository{ent: &entity.LibraryVersionEntity{}},
			req:      view.LibraryVersionPatchReq{Status: &archived},
			wantCode: exception.InvalidParameterValue,
			wantHTTP: http.StatusBadRequest,
		},
		{
			name:     "missing version",
			repo:     &patchVersionRepository{},
			req:      view.LibraryVersionPatchReq{Status: statusPtr(view.VersionStatusRelease)},
			wantCode: exception.LibraryVersionNotFound,
			wantHTTP: http.StatusNotFound,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			svc := libraryVersionServiceImpl{libraryVersionRepository: tt.repo}
			_, err := svc.Patch(context.Background(), "lib", "1.0.0", tt.req)
			var customErr *exception.CustomError
			if !errors.As(err, &customErr) {
				t.Fatalf("got %v, want a CustomError with code %s", err, tt.wantCode)
			}
			if customErr.Code != tt.wantCode || customErr.Status != tt.wantHTTP {
				t.Errorf("got code %s status %d, want code %s status %d", customErr.Code, customErr.Status, tt.wantCode, tt.wantHTTP)
			}
		})
	}
}

func statusPtr(status view.VersionStatus) *view.VersionStatus {
	return &status
}

func TestResolvePreviousVersionFromJSON(t *testing.T) {
	service := libraryVersionServiceImpl{libraryVersionRepository: previousVersionRepository{}}
	tests := []struct {
		name string
		body string
		want string
	}{
		{name: "omitted", body: `{"version":"2.0.0"}`, want: ""},
		{name: "null", body: `{"version":"2.0.0","previousVersion":null}`, want: ""},
		{name: "empty", body: `{"version":"2.0.0","previousVersion":""}`, want: ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var req view.LibraryVersionImportReq
			if err := json.Unmarshal([]byte(tt.body), &req); err != nil {
				t.Fatalf("unmarshal: %v", err)
			}
			got, err := service.resolvePreviousVersion(context.Background(), "lib", req)
			if err != nil || got != tt.want {
				t.Errorf("got %q, %v; want %q", got, err, tt.want)
			}
		})
	}
}
