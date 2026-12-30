package service

import (
	"context"
	"reflect"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/client"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/entity"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/repository"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/view"
)

type singleDocumentApihubClient struct {
	client.ApihubClient
}

func (singleDocumentApihubClient) GetVersionDocuments(context.Context, string, string) (*view.VersionDocuments, error) {
	return &view.VersionDocuments{Documents: []view.PublishedDocument{{FileId: "doc.json", Slug: "doc-json", Type: view.OpenAPI30Type}}}, nil
}

type fakeLinterSelectorService []view.LinterAndRuleset

func (f fakeLinterSelectorService) SelectLintersAndRuleset(context.Context, view.ApiType, string) []view.LinterAndRuleset {
	return f
}

type fakeScoringService struct {
	ScoringService
}

func (fakeScoringService) CalculateScore(context.Context, string, string, int) (view.VersionScore, error) {
	return view.VersionScore{}, nil
}

type fakeVersionLintTaskRepository struct {
	repository.VersionLintTaskRepository
	task    entity.VersionLintTask
	version *entity.LintedVersion
	score   *entity.VersionScore
}

func (f *fakeVersionLintTaskRepository) GetTaskById(context.Context, string) (*entity.VersionLintTask, error) {
	return &f.task, nil
}

func (f *fakeVersionLintTaskRepository) VersionLintCompleted(_ context.Context, _ string, version *entity.LintedVersion, score *entity.VersionScore) error {
	f.version, f.score = version, score
	return nil
}

type fakeDocLintTaskRepository struct {
	repository.DocLintTaskRepository
	saved []entity.DocumentLintTask
}

func (f *fakeDocLintTaskRepository) SaveDocTasksAndUpdVer(_ context.Context, tasks []entity.DocumentLintTask, _ string) error {
	f.saved = tasks
	return nil
}

func TestProcessVersionLintTask(t *testing.T) {
	spectral := view.LinterAndRuleset{Linter: view.SpectralLinter, RulesetId: "spectral-ruleset"}
	ai := view.LinterAndRuleset{Linter: view.AiLinter, RulesetId: "ai-ruleset"}
	regularTask := entity.VersionLintTask{Id: "task-1", PackageId: "pkg", Version: "1.0", Revision: 1}
	migrationTask := regularTask
	migrationTask.Metadata = &entity.VersionLintTaskMetadata{MigrationId: "migration-1"}
	migrationTask.Priority = migrationTaskPriority

	tests := []struct {
		name        string
		task        entity.VersionLintTask
		linters     []view.LinterAndRuleset
		wantLinters []view.Linter
	}{
		{"regular task uses all linters", regularTask, []view.LinterAndRuleset{spectral, ai}, []view.Linter{view.SpectralLinter, view.AiLinter}},
		{"migration task skips the AI linter", migrationTask, []view.LinterAndRuleset{spectral, ai}, []view.Linter{view.SpectralLinter}},
		{"migration task with only the AI linter completes at once", migrationTask, []view.LinterAndRuleset{ai}, nil},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			verRepo := &fakeVersionLintTaskRepository{task: tt.task}
			docRepo := &fakeDocLintTaskRepository{}
			processor := versionTaskProcessorImpl{
				verRepo:               verRepo,
				docRepo:               docRepo,
				cl:                    singleDocumentApihubClient{},
				linterSelectorService: fakeLinterSelectorService(tt.linters),
				scoringService:        fakeScoringService{},
			}

			processor.processVersionLintTask(tt.task.Id)

			var gotLinters []view.Linter
			for _, docTask := range docRepo.saved {
				gotLinters = append(gotLinters, docTask.Linter)
				if docTask.Priority != tt.task.Priority {
					t.Errorf("%s doc task has priority %d, want %d", docTask.Linter, docTask.Priority, tt.task.Priority)
				}
			}
			if !reflect.DeepEqual(gotLinters, tt.wantLinters) {
				t.Fatalf("got doc tasks for linters %v, want %v", gotLinters, tt.wantLinters)
			}

			if len(tt.wantLinters) > 0 {
				if verRepo.version != nil {
					t.Fatalf("version is completed before its documents are linted: %+v", verRepo.version)
				}
				return
			}
			if verRepo.version == nil || verRepo.score == nil {
				t.Fatal("version without doc tasks is not completed")
			}
			if verRepo.version.LintStatus != view.VersionStatusSuccess || verRepo.version.VersionLintTaskId != tt.task.Id {
				t.Errorf("unexpected linted version %+v", verRepo.version)
			}
			if verRepo.score.VersionLintTaskId != tt.task.Id {
				t.Errorf("score has task id %q, want %q", verRepo.score.VersionLintTaskId, tt.task.Id)
			}
		})
	}
}
