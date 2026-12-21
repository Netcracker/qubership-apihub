package service

import (
	"archive/zip"
	"bytes"
	"context"
	"net/http"
	"strings"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

const emptyReport = `{"artifacts":[]}`

func TestReadImportResult(t *testing.T) {
	withPrevious := importBuild(map[string]interface{}{view.BuildMetadataPreviousVersion: "1.0.0"})
	withoutPrevious := importBuild(map[string]interface{}{})

	tests := []struct {
		name           string
		build          entity.BuildEntity
		entries        map[string]string
		wantComparison bool
		wantError      string
	}{
		{
			name:    "first version has only the report",
			build:   withoutPrevious,
			entries: map[string]string{view.ResultReportEntry: emptyReport},
		},
		{
			name:           "later version has the report and the diff",
			build:          withPrevious,
			entries:        map[string]string{view.ResultReportEntry: emptyReport, view.ResultDiffEntry: emptyReport},
			wantComparison: true,
		},
		{
			name:      "report is required",
			build:     withoutPrevious,
			entries:   map[string]string{view.ResultDiffEntry: emptyReport},
			wantError: "report.json is missing",
		},
		{
			name:      "diff is required when the build names a previous version",
			build:     withPrevious,
			entries:   map[string]string{view.ResultReportEntry: emptyReport},
			wantError: "diff.json is missing",
		},
		{
			name:      "diff is rejected when the build names no previous version",
			build:     withoutPrevious,
			entries:   map[string]string{view.ResultReportEntry: emptyReport, view.ResultDiffEntry: emptyReport},
			wantError: "names no previous version",
		},
		{
			name:      "malformed report",
			build:     withoutPrevious,
			entries:   map[string]string{view.ResultReportEntry: "{"},
			wantError: "failed to parse report.json",
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			result, err := readImportResult(test.build, makeZip(t, test.entries))
			if test.wantError != "" {
				if err == nil || !strings.Contains(err.Error(), test.wantError) {
					t.Fatalf("got error %v, want one containing %q", err, test.wantError)
				}
				return
			}
			if err != nil {
				t.Fatalf("readImportResult failed: %v", err)
			}
			if (result.Comparison != nil) != test.wantComparison {
				t.Errorf("comparison is %+v, want present: %v", result.Comparison, test.wantComparison)
			}
		})
	}
}

func TestReadImportResultRejectsANonZip(t *testing.T) {
	_, err := readImportResult(importBuild(nil), []byte("not a zip"))
	if err == nil || !strings.Contains(err.Error(), "not a readable ZIP") {
		t.Fatalf("got error %v, want a ZIP error", err)
	}
}

func importBuild(metadata map[string]interface{}) entity.BuildEntity {
	if metadata == nil {
		metadata = map[string]interface{}{}
	}
	if _, ok := metadata[view.BuildMetadataVersionStatus]; !ok {
		metadata[view.BuildMetadataVersionStatus] = string(view.VersionStatusRelease)
	}
	return entity.BuildEntity{
		BuildId:       "build-1",
		CatalogItemId: "lib-1",
		Version:       "2.0.0",
		BuildType:     string(view.BuildTypeImport),
		Metadata:      metadata,
	}
}

func makeZip(t *testing.T, entries map[string]string) []byte {
	t.Helper()
	buffer := bytes.Buffer{}
	writer := zip.NewWriter(&buffer)
	for name, content := range entries {
		entryWriter, err := writer.Create(name)
		if err != nil {
			t.Fatalf("failed to create %s: %v", name, err)
		}
		if _, err := entryWriter.Write([]byte(content)); err != nil {
			t.Fatalf("failed to write %s: %v", name, err)
		}
	}
	if err := writer.Close(); err != nil {
		t.Fatalf("failed to close the ZIP: %v", err)
	}
	return buffer.Bytes()
}

func TestCompletedImportRecordsTheRequester(t *testing.T) {
	activity := &recordingActivity{}
	svc := buildServiceImpl{activity: activity}
	svc.trackCompletedImport(&entity.BuildEntity{
		CatalogItemId: "lib",
		Version:       "1.2.0",
		CreatedBy:     "ada",
		Metadata: map[string]interface{}{
			view.BuildMetadataVersionStatus:   "release",
			view.BuildMetadataPreviousVersion: "1.0.0",
		},
	})
	if len(activity.events) != 1 {
		t.Fatalf("events = %d", len(activity.events))
	}
	event := activity.events[0]
	if event.Type != view.ATETImportVersion || event.UserId != "ada" || event.CatalogItemId != "lib" {
		t.Fatalf("event = %+v", event)
	}
	if event.Params["version"] != "1.2.0" || event.Params["status"] != "release" || event.Params["previousVersion"] != "1.0.0" {
		t.Fatalf("params = %+v", event.Params)
	}

	svc.trackCompletedImport(&entity.BuildEntity{CatalogItemId: "lib", Version: "1.0.0"})
	if len(activity.events) != 1 {
		t.Fatalf("an import with no requester recorded %d events", len(activity.events))
	}
}

type reassignedBuildRepository struct {
	repository.BuildRepository
	build entity.BuildEntity
}

func (r reassignedBuildRepository) Get(context.Context, string, bool) (*entity.BuildEntity, error) {
	return &r.build, nil
}

func (r reassignedBuildRepository) Heartbeat(context.Context, entity.BuildEntity) error {
	return repository.ErrBuildNotRunning
}

func (r reassignedBuildRepository) UpdateStatus(context.Context, entity.BuildEntity, view.BuildStatus, string) error {
	return repository.ErrBuildNotRunning
}

func (r reassignedBuildRepository) PublishImport(context.Context, entity.BuildEntity, repository.ImportResult) error {
	return repository.ErrBuildNotRunning
}

func TestPostStatusRejectsAssignmentLostDuringRequest(t *testing.T) {
	build := importBuild(nil)
	build.Status = string(view.StatusRunning)
	build.BuilderId = "builder-1"
	svc := buildServiceImpl{buildRepository: reassignedBuildRepository{build: build}}
	data := makeZip(t, map[string]string{view.ResultReportEntry: emptyReport})
	for _, status := range []view.BuildStatus{view.StatusRunning, view.StatusError, view.StatusComplete} {
		t.Run(string(status), func(t *testing.T) {
			err := svc.PostStatus(context.Background(), build.BuildId, build.BuilderId, status, data, "build failed")
			assertCatalogError(t, err, http.StatusConflict, exception.InvalidBuildStatus)
		})
	}
}
