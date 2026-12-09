package service

import (
	"context"
	"errors"
	"reflect"
	"testing"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/config"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/repository"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/view"
)

type retryProcessRepoStub struct {
	repository.ValidationProcessRepository

	candidateIds []string
	findErr      error
	started      map[string]bool
	startErr     map[string]error

	startedIds      []string
	optionalLinters []view.Linter
}

func (r *retryProcessRepoStub) FindRetryCandidateProcessIds(_ context.Context, _ int, _ time.Duration, _ time.Duration, _ int) ([]string, error) {
	return r.candidateIds, r.findErr
}

func (r *retryProcessRepoStub) StartProcessRetry(_ context.Context, processId string, _ int, _ time.Duration, optionalLinters []view.Linter) (bool, error) {
	r.startedIds = append(r.startedIds, processId)
	r.optionalLinters = optionalLinters
	return r.started[processId], r.startErr[processId]
}

type retryLinterConfigStub struct {
	LinterConfigService

	configs []view.InternalLinterConfig
}

func (s *retryLinterConfigStub) GetInternalLinterConfigs() []view.InternalLinterConfig {
	return s.configs
}

func TestRetryValidationProcessor_RetryProcesses(t *testing.T) {
	tests := []struct {
		name           string
		candidateIds   []string
		findErr        error
		configs        []view.InternalLinterConfig
		started        map[string]bool
		startErr       map[string]error
		wantStartedIds []string
		wantOptional   []view.Linter
		wantSignals    int
	}{
		{
			name:        "find error sends no signals",
			findErr:     errors.New("db unavailable"),
			wantSignals: 0,
		},
		{
			name:        "no candidates starts no retry",
			wantSignals: 0,
		},
		{
			name:         "no started process wakes nobody",
			candidateIds: []string{"p1"},
			configs: []view.InternalLinterConfig{
				{Linter: view.SpectralLinter, Optional: false},
			},
			wantStartedIds: []string{"p1"},
			wantOptional:   []view.Linter{},
			wantSignals:    0,
		},
		{
			name:         "a retry error on one process does not stop the batch",
			candidateIds: []string{"p1", "p2", "p3"},
			configs: []view.InternalLinterConfig{
				{Linter: view.SpectralLinter, Optional: false},
				{Linter: view.AiLinter, Optional: true},
			},
			startErr:       map[string]error{"p1": errors.New("timeout")},
			started:        map[string]bool{"p3": true},
			wantStartedIds: []string{"p1", "p2", "p3"},
			wantOptional:   []view.Linter{view.AiLinter},
			wantSignals:    1,
		},
		{
			name:           "multiple started processes do not block on buffered notify channels",
			candidateIds:   []string{"p1", "p2"},
			started:        map[string]bool{"p1": true, "p2": true},
			wantStartedIds: []string{"p1", "p2"},
			wantOptional:   []view.Linter{},
			wantSignals:    1,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			repo := &retryProcessRepoStub{
				candidateIds: tt.candidateIds,
				findErr:      tt.findErr,
				started:      tt.started,
				startErr:     tt.startErr,
			}
			versionNotify := make(chan struct{}, 1)
			docNotify := make(chan struct{}, 1)
			scoringNotify := make(chan struct{}, 1)

			p := newRetryValidationProcessor(
				repo,
				&retryLinterConfigStub{configs: tt.configs},
				config.ValidationRetryConfig{Enabled: true, MaxAttempts: 3, RetryDelay: 5 * time.Minute},
				versionNotify,
				docNotify,
				scoringNotify,
			)

			p.retryProcesses(context.Background())

			if !reflect.DeepEqual(repo.startedIds, tt.wantStartedIds) {
				t.Fatalf("startedIds = %v, want %v", repo.startedIds, tt.wantStartedIds)
			}
			if tt.wantOptional != nil && !reflect.DeepEqual(repo.optionalLinters, tt.wantOptional) {
				t.Fatalf("optionalLinters = %#v, want %#v", repo.optionalLinters, tt.wantOptional)
			}
			if len(versionNotify) != tt.wantSignals || len(docNotify) != tt.wantSignals || len(scoringNotify) != tt.wantSignals {
				t.Fatalf("signals version=%d doc=%d scoring=%d, want %d each",
					len(versionNotify), len(docNotify), len(scoringNotify), tt.wantSignals)
			}
		})
	}
}
