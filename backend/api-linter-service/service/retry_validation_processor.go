package service

import (
	"context"
	"runtime/debug"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/config"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/repository"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/utils"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/view"
	log "github.com/sirupsen/logrus"
)

const (
	validationRetryPollInterval = 1 * time.Minute
	validationRetryMaxAge       = 7 * 24 * time.Hour
	validationRetryBatchSize    = 50
)

func NewRetryValidationProcessor(
	processRepo repository.ValidationProcessRepository,
	linterConfigService LinterConfigService,
	cfg config.ValidationRetryConfig,
	versionTaskNotify chan<- struct{},
	docTaskNotify chan<- struct{},
	scoringTaskNotify chan<- struct{},
) {
	if !cfg.Enabled {
		log.Info("Validation retry processor is disabled")
		return
	}

	p := newRetryValidationProcessor(
		processRepo,
		linterConfigService,
		cfg,
		versionTaskNotify,
		docTaskNotify,
		scoringTaskNotify,
	)
	ctx := context.Background()

	utils.SafeAsync(func() {
		t := time.NewTicker(validationRetryPollInterval)
		defer t.Stop()
		for range t.C {
			p.retryProcesses(ctx)
		}
	})
}

func newRetryValidationProcessor(
	processRepo repository.ValidationProcessRepository,
	linterConfigService LinterConfigService,
	cfg config.ValidationRetryConfig,
	versionTaskNotify chan<- struct{},
	docTaskNotify chan<- struct{},
	scoringTaskNotify chan<- struct{},
) *retryValidationProcessor {
	optionalLinters := make([]view.Linter, 0)
	for _, linterCfg := range linterConfigService.GetInternalLinterConfigs() {
		if linterCfg.Optional {
			optionalLinters = append(optionalLinters, linterCfg.Linter)
		}
	}

	return &retryValidationProcessor{
		processRepo:       processRepo,
		optionalLinters:   optionalLinters,
		cfg:               cfg,
		versionTaskNotify: versionTaskNotify,
		docTaskNotify:     docTaskNotify,
		scoringTaskNotify: scoringTaskNotify,
	}
}

type retryValidationProcessor struct {
	processRepo       repository.ValidationProcessRepository
	optionalLinters   []view.Linter
	cfg               config.ValidationRetryConfig
	versionTaskNotify chan<- struct{}
	docTaskNotify     chan<- struct{}
	scoringTaskNotify chan<- struct{}
}

func (p *retryValidationProcessor) retryProcesses(ctx context.Context) {
	// Recovers here so that a panic in one pass is logged and the next pass still runs; otherwise it would end the
	// goroutine that calls retryProcesses and no failed validation process would be retried again.
	defer func() {
		if r := recover(); r != nil {
			log.Errorf("Validation retry processor failed with panic: %v\n%s", r, debug.Stack())
		}
	}()
	ids, err := p.processRepo.FindRetryCandidateProcessIds(ctx, p.cfg.MaxAttempts, p.cfg.RetryDelay, validationRetryMaxAge, validationRetryBatchSize)
	if err != nil {
		log.Errorf("Failed to find retry candidate validation processes: %s", err)
		return
	}
	if len(ids) == 0 {
		return
	}

	for _, id := range ids {
		started, err := p.processRepo.StartProcessRetry(ctx, id, p.cfg.MaxAttempts, p.cfg.RetryDelay, p.optionalLinters)
		if err != nil {
			log.Errorf("Failed to start a retry of validation process %s: %s", id, err)
			continue
		}
		if started {
			log.Infof("Started a retry of validation process %s", id)
			p.notifyProcessors()
		}
	}
}

func (p *retryValidationProcessor) notifyProcessors() {
	select {
	case p.versionTaskNotify <- struct{}{}:
	default:
	}
	select {
	case p.docTaskNotify <- struct{}{}:
	default:
	}
	select {
	case p.scoringTaskNotify <- struct{}{}:
	default:
	}
}
