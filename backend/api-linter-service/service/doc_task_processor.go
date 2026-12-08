package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"runtime/debug"
	"strconv"
	"sync/atomic"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/client"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/entity"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/exception"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/repository"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/secctx"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/utils"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/view"
	"github.com/google/uuid"
	log "github.com/sirupsen/logrus"
	"golang.org/x/sync/errgroup"
	"gopkg.in/yaml.v3"
)

type DocTaskProcessor interface {
	Start()
}

func NewDocTaskProcessor(docTaskRepo repository.DocLintTaskRepository, ruleSetRepository repository.RulesetRepository,
	docResultRepository repository.DocResultRepository, lintResultRepository repository.LintResultRepository,
	aiLintStatsRepository repository.AiLintStatsRepository, cl client.ApihubClient, spectralExecutor SpectralExecutor, aiOasExecutor AiOasExecutor, executorId string, spectralLinterWorkers, aiLinterWorkers int, docTaskNotify <-chan struct{}) DocTaskProcessor {
	return &docTaskProcessorImpl{
		docTaskRepo:           docTaskRepo,
		ruleSetRepository:     ruleSetRepository,
		docResultRepository:   docResultRepository,
		lintResultRepository:  lintResultRepository,
		aiLintStatsRepo:       aiLintStatsRepository,
		cl:                    cl,
		spectralExecutor:      spectralExecutor,
		aiOasExecutor:         aiOasExecutor,
		executorId:            executorId,
		spectralLinterWorkers: spectralLinterWorkers,
		aiLinterWorkers:       aiLinterWorkers,
		docTaskNotify:         docTaskNotify,
	}
}

type docTaskProcessorImpl struct {
	docTaskRepo          repository.DocLintTaskRepository
	ruleSetRepository    repository.RulesetRepository
	docResultRepository  repository.DocResultRepository
	lintResultRepository repository.LintResultRepository
	aiLintStatsRepo      repository.AiLintStatsRepository
	cl                   client.ApihubClient
	spectralExecutor     SpectralExecutor
	aiOasExecutor        AiOasExecutor

	executorId            string
	spectralLinterWorkers int
	aiLinterWorkers       int
	docTaskNotify         <-chan struct{}
}

func (d docTaskProcessorImpl) Start() {
	for i := 0; i < d.spectralLinterWorkers; i++ {
		workerExecutorId := "spectral_" + strconv.Itoa(i) + "_" + d.executorId
		utils.SafeAsync(func() {
			d.runWorkerLoop(workerExecutorId, view.SpectralLinter)
			log.Infof("docTaskProcessorImpl: Spectral worker %s exited", workerExecutorId)
		})
	}

	for i := 0; i < d.aiLinterWorkers; i++ {
		workerExecutorId := "ai_" + strconv.Itoa(i) + "_" + d.executorId
		utils.SafeAsync(func() {
			d.runWorkerLoop(workerExecutorId, view.AiLinter)
			log.Infof("docTaskProcessorImpl: AI worker %s exited", workerExecutorId)
		})
	}
	log.Infof("docTaskProcessorImpl: started %d Spectral and %d AI linter workers", d.spectralLinterWorkers, d.aiLinterWorkers)
}

func (d docTaskProcessorImpl) runWorkerLoop(workerExecutorId string, linters ...view.Linter) {
	ticker := time.NewTicker(time.Second * 5)
	defer ticker.Stop()

	running := atomic.Bool{}
	for {
		if running.Load() {
			log.Tracef("docTaskProcessorImpl id=%s: worker skipped, still running", workerExecutorId)
			<-ticker.C
			continue
		}

		select {
		case <-ticker.C:
			// periodic poll
		case _, ok := <-d.docTaskNotify:
			if !ok {
				log.Errorf("docTaskProcessorImpl id=%s: notification channel is closed, worker stopped", workerExecutorId)
				return
			}
			// interrupt sleep and start processing immediately when doc lint task is created
			log.Tracef("docTaskProcessorImpl id=%s: woken by doc task notify", workerExecutorId)
		}
		running.Store(true)
		utils.SafeAsync(func() {
			defer running.Store(false)
			for {
				moreWork := d.processTask(workerExecutorId, linters...)
				if !moreWork {
					break
				}
				log.Tracef("docTaskProcessorImpl: keep on running")
			}
		})
	}
}

func (d docTaskProcessorImpl) processTask(workerExecutorId string, linters ...view.Linter) bool {
	task, err := d.docTaskRepo.FindFreeDocTask(context.Background(), workerExecutorId, linters...)
	if err != nil {
		log.Errorf("Error finding free doc task: %s", err)
		return false
	}
	if task != nil {
		d.processDocTask(secctx.MakeSysadminContext(context.Background()), *task)
		return true
	}
	return false
}

func (d docTaskProcessorImpl) handleError(ctx context.Context, task entity.DocumentLintTask, taskErr error, lintTimeMs int64) {
	log.Infof("Doc task %s failed with error: %s", task.Id, exception.FormatErrorWithDebug(taskErr))

	docEnt := entity.LintedDocument{
		PackageId:         task.PackageId,
		Version:           task.Version,
		Revision:          task.Revision,
		Slug:              task.FileSlug,
		FileId:            task.FileId,
		SpecificationType: task.APIType,
		RulesetId:         task.RulesetId,
		DataHash:          "", // set to empty string because in some error cases it is not available
		LintStatus:        view.StatusError,
		LintDetails:       taskErr.Error(),
	}

	saved, err := d.docResultRepository.SaveLintResult(ctx, task.VersionLintTaskId, task.Id, view.StatusError, exception.FormatErrorWithDebug(taskErr),
		ClassifyError(taskErr), lintTimeMs, docEnt, nil, task.ExecutorId)
	if err != nil {
		log.Errorf("Handle error for doc task %s failed: unable to save lint result: %s", task.Id, err)
		return
	}
	if !saved {
		log.Infof("Doc task %s is closed without a result: version lint task %s is already finished", task.Id, task.VersionLintTaskId)
	}
}

func (d docTaskProcessorImpl) processDocTask(ctx context.Context, task entity.DocumentLintTask) {
	start := time.Now()

	runningC := make(chan struct{})
	defer func() {
		close(runningC)
	}()
	defer func() {
		if r := recover(); r != nil {
			log.Errorf("Doc task %s failed with panic: %v\n%s", task.Id, r, debug.Stack())
			d.handleError(ctx, task, &exception.CustomError{
				Status:  http.StatusInternalServerError,
				Code:    exception.ValidationInternalError,
				Message: exception.ValidationInternalErrorMsg,
				Debug:   fmt.Sprintf("panic: %v", r),
			}, time.Since(start).Milliseconds())
		}
	}()

	// Update last_active during long run
	utils.SafeAsync(func() {
		t := time.NewTicker(time.Second * 5)

		for {
			select {
			case <-ctx.Done():
				t.Stop()
				return
			case _, ok := <-t.C:
				if !ok {
					t.Stop()
					return
				}
				owned, err := d.docTaskRepo.UpdateLastActive(ctx, task.Id, task.ExecutorId)
				if err != nil {
					log.Errorf("Error updating last_active of doc task %s: %s", task.Id, err)
				} else if !owned {
					log.Debugf("Keepalive for doc task %s skipped: the task is finished or executor %s no longer owns it", task.Id, task.ExecutorId)
				}
				log.Tracef("Keepalive for doc task %s", task.Id)
			case _, ok := <-runningC:
				if !ok {
					t.Stop()
					return
				}
			}
		}
	})

	data, err := d.cl.GetDocumentRawData(ctx, task.PackageId, fmt.Sprintf("%s@%d", task.Version, task.Revision), task.FileSlug)
	if err != nil {
		d.handleError(ctx, task, err, time.Since(start).Milliseconds())
		return
	}

	if data == nil {
		d.handleError(ctx, task, &exception.CustomError{
			Status:    http.StatusNotFound,
			Code:      exception.ApihubResourceNotFound,
			Message:   exception.ApihubResourceNotFoundMsg,
			Debug:     fmt.Sprintf("document %s not found for package %s, version %s@%d", task.FileSlug, task.PackageId, task.Version, task.Revision),
			Retriable: true,
		}, time.Since(start).Milliseconds())
		return
	}

	if len(data) == 0 {
		d.handleError(ctx, task, &exception.CustomError{
			Status:  http.StatusInternalServerError,
			Code:    exception.ValidationInternalError,
			Message: exception.ValidationInternalErrorMsg,
			Debug:   "document data is empty",
		}, time.Since(start).Milliseconds())
		return
	}

	docHash := utils.CreateSHA256Hash(data)

	if !task.Recalculate {
		// Validation shortcut: reuse cached result if document (by hash) + ruleset was already linted with same linter version
		currentLinterVersion := d.getLinterVersion(task.Linter)
		cached, err := d.lintResultRepository.GetLintResult(ctx, docHash, task.RulesetId)
		if err != nil {
			log.Warnf("Failed to check lint cache for task %s: %s", task.Id, err)
		}
		if cached != nil && cached.LinterVersion == currentLinterVersion {
			log.Infof("Linter %s: using cached lint result for doc %s (task id = %s), hash = %s", task.Linter, task.FileId, task.Id, docHash)
			d.saveLintResultFromCache(ctx, task, docHash, cached, time.Since(start).Milliseconds())
			return
		}
	}

	tempDir := filepath.Join(os.TempDir(), task.Id)
	if err := os.MkdirAll(tempDir, 0700); err != nil {
		d.handleError(ctx, task, fmt.Errorf("error creating temp directory: %w", wrapLocalFSError(err, exception.ValidationInternalError, exception.ValidationInternalErrorMsg)), time.Since(start).Milliseconds())
		return
	}
	defer os.RemoveAll(tempDir)
	ext := filepath.Ext(task.FileId)
	fileName := "file" + ext // Some linters (e.g. Spectral) have a problem with some characters is file names, so generating a safe one.
	filePath := filepath.Join(tempDir, fileName)
	if err := os.WriteFile(filePath, data, 0600); err != nil {
		d.handleError(ctx, task, fmt.Errorf("error writing doc file: %w", wrapLocalFSError(err, exception.ValidationInternalError, exception.ValidationInternalErrorMsg)), time.Since(start).Milliseconds())
		return
	}

	rs, err := d.ruleSetRepository.GetRulesetWithData(ctx, task.RulesetId)
	if err != nil {
		d.handleError(ctx, task, fmt.Errorf("error getting ruleset: %w", wrapDBError(err)), time.Since(start).Milliseconds())
		return
	}
	if rs == nil {
		d.handleError(ctx, task, &exception.CustomError{
			Status:  http.StatusInternalServerError,
			Code:    exception.ValidationInternalError,
			Message: exception.ValidationInternalErrorMsg,
			Debug:   fmt.Sprintf("ruleset %s not found", task.RulesetId),
		}, time.Since(start).Milliseconds())
		return
	}
	rsExt := filepath.Ext(rs.FileName)
	rulesetFileName := "ruleset" + rsExt // Some linters (e.g. Spectral) have a problem with some characters is file names, so generating a safe one.
	rulesetPath := filepath.Join(tempDir, rulesetFileName)
	if err := os.WriteFile(rulesetPath, rs.Data, 0600); err != nil {
		d.handleError(ctx, task, fmt.Errorf("error writing ruleset file: %w", wrapLocalFSError(err, exception.ValidationInternalError, exception.ValidationInternalErrorMsg)), time.Since(start).Milliseconds())
		return
	}

	status := view.StatusSuccess
	details := ""
	var taskErr error
	var result []byte
	var report []interface{}
	var summary view.SpectralResultSummary
	var sumAsMap map[string]interface{}
	var LinterVersion string
	var calcTimeMs int64
	logDetails := ""

	if task.Linter == view.SpectralLinter {
		// TODO: move prepare file here?

		// it might take a long time due to linter lock or just long execution
		var resultPath string

		log.Infof("Processing by spectral doc %s (task id = %s) for package %s, version %s@%d. executorId=%s", task.FileId, task.Id, task.PackageId, task.Version, task.Revision, task.ExecutorId)
		resultPath, calcTimeMs, err = d.spectralExecutor.LintLocalDoc(filePath, rulesetPath)
		if err != nil {
			status = view.StatusError
			taskErr = fmt.Errorf("error linting doc with spectral: %w", err)
		}

		if status == view.StatusSuccess {
			result, err = os.ReadFile(resultPath)
			if err != nil {
				status = view.StatusError
				taskErr = fmt.Errorf("error reading result file: %w", wrapLocalFSError(err, exception.SpectralExecutionError, exception.SpectralExecutionErrorMsg))
			}
			log.Tracef("result file size is %d bytes", len(result))
		}

		if status == view.StatusSuccess {
			err = json.Unmarshal(result, &report)
			if err != nil {
				status = view.StatusError
				var unmarshalErr error = &exception.CustomError{
					Status:  http.StatusInternalServerError,
					Code:    exception.SpectralExecutionError,
					Message: exception.SpectralExecutionErrorMsg,
					Debug:   err.Error(),
				}
				taskErr = fmt.Errorf("error unmarshalling result: %w", unmarshalErr)
			}
		}

		if status == view.StatusSuccess {
			summary = calculateSpectralSummary(report)

			sumJson, err := json.Marshal(summary)
			if err != nil {
				status = view.StatusError
				taskErr = &exception.CustomError{
					Status:  http.StatusInternalServerError,
					Code:    exception.ValidationInternalError,
					Message: exception.ValidationInternalErrorMsg,
					Debug:   fmt.Sprintf("error marshaling summary: %s", err),
				}
			} else {
				err = json.Unmarshal(sumJson, &sumAsMap)
				if err != nil {
					status = view.StatusError
					taskErr = &exception.CustomError{
						Status:  http.StatusInternalServerError,
						Code:    exception.ValidationInternalError,
						Message: exception.ValidationInternalErrorMsg,
						Debug:   fmt.Sprintf("error unmarshaling summary: %s", err),
					}
				}
			}
		}

		LinterVersion = d.spectralExecutor.GetLinterVersion()
		log.Tracef("Spectral linter version is %s", LinterVersion)
	}

	if task.Linter == view.AiLinter {
		doc, err := d.cl.GetDocumentDetails(ctx, task.PackageId, fmt.Sprintf("%s@%d", task.Version, task.Revision), task.FileSlug)
		if err != nil {
			status = view.StatusError
			taskErr = fmt.Errorf("error getting document details: %w", err)
		} else if doc == nil {
			status = view.StatusError
			taskErr = &exception.CustomError{
				Status:    http.StatusNotFound,
				Code:      exception.ApihubResourceNotFound,
				Message:   exception.ApihubResourceNotFoundMsg,
				Debug:     fmt.Sprintf("document details for %s not found for package %s, version %s@%d", task.FileSlug, task.PackageId, task.Version, task.Revision),
				Retriable: true,
			}
		}

		var rulesetData view.AiRuleset

		if status == view.StatusSuccess {
			err = yaml.Unmarshal(rs.Data, &rulesetData)
			if err != nil {
				status = view.StatusError
				taskErr = &exception.CustomError{
					Status:  http.StatusInternalServerError,
					Code:    exception.ValidationInternalError,
					Message: exception.ValidationInternalErrorMsg,
					Debug:   fmt.Sprintf("failed to unmarshal AI ruleset: %s", err),
				}
			}
		}

		var issues []view.ValidationIssue

		if status == view.StatusSuccess {
			log.Infof("Processing by AI linter doc %s (task id = %s) operations count = %d for package %s, version %s@%d. executorId=%s", task.FileId, task.Id, len(doc.Operations), task.PackageId, task.Version, task.Revision, task.ExecutorId)
			issues, calcTimeMs, err = d.lintDocumentWithAi(ctx, task, doc.Operations, rulesetData)
			if err != nil {
				status = view.StatusError
				taskErr = err
			}
		}

		if status == view.StatusSuccess {
			for _, issue := range issues {
				switch issue.Severity {
				case "error":
					summary.ErrorCount += 1
				case "warning":
					summary.WarningCount += 1
				case "info":
					summary.InfoCount += 1
				case "hint":
					summary.HintCount += 1
				}
			}

			sumJson, err := json.Marshal(summary)
			if err != nil {
				status = view.StatusError
				taskErr = &exception.CustomError{
					Status:  http.StatusInternalServerError,
					Code:    exception.ValidationInternalError,
					Message: exception.ValidationInternalErrorMsg,
					Debug:   fmt.Sprintf("error marshaling summary: %s", err),
				}
			} else {
				err = json.Unmarshal(sumJson, &sumAsMap)
				if err != nil {
					status = view.StatusError
					taskErr = &exception.CustomError{
						Status:  http.StatusInternalServerError,
						Code:    exception.ValidationInternalError,
						Message: exception.ValidationInternalErrorMsg,
						Debug:   fmt.Sprintf("error unmarshaling summary: %s", err),
					}
				}
			}
		}

		LinterVersion = d.aiOasExecutor.GetLinterVersion()

		if status == view.StatusSuccess {
			issuesB, err := json.Marshal(issues)
			if err != nil {
				status = view.StatusError
				taskErr = &exception.CustomError{
					Status:  http.StatusInternalServerError,
					Code:    exception.ValidationInternalError,
					Message: exception.ValidationInternalErrorMsg,
					Debug:   fmt.Sprintf("error marshaling issues: %s", err),
				}
			} else {
				result = issuesB
			}
		}
	}

	var taskDetails string
	if taskErr != nil {
		details = taskErr.Error()
		taskDetails = exception.FormatErrorWithDebug(taskErr)
		logDetails = fmt.Sprintf("details = %s, ", taskDetails)
	}

	if LinterVersion != "" { // if lint was performed
		logLintFinished := log.Infof
		if status == view.StatusError {
			logLintFinished = log.Errorf
		}
		logLintFinished("%s lint finished for doc %s (task id = %s), status = %s, %sProcessing time = %+vms", task.Linter, task.FileId, task.Id, status, logDetails, calcTimeMs)

		log.Tracef("%s linter version is %s", task.Linter, LinterVersion)

		docEnt := entity.LintedDocument{
			PackageId:         task.PackageId,
			Version:           task.Version,
			Revision:          task.Revision,
			Slug:              task.FileSlug,
			FileId:            task.FileId,
			SpecificationType: task.APIType,
			RulesetId:         task.RulesetId,
			DataHash:          docHash,
			LintStatus:        status,
			LintDetails:       details,
		}

		var lintFileResult *entity.LintFileResult

		if status == view.StatusSuccess {
			lintFileResult = &entity.LintFileResult{
				DataHash:      docHash,
				RulesetId:     task.RulesetId,
				LinterVersion: LinterVersion,
				Data:          result,
				Summary:       sumAsMap,
			}
		}

		saved, err := d.docResultRepository.SaveLintResult(context.Background(), task.VersionLintTaskId, task.Id, status, taskDetails, ClassifyError(taskErr), calcTimeMs, docEnt, lintFileResult, task.ExecutorId)
		if err != nil {
			d.handleError(ctx, task, fmt.Errorf("failed to save lint result with error: %w", wrapDBError(err)), time.Since(start).Milliseconds())
			return
		}
		if !saved {
			log.Infof("Doc task %s is closed without a result: version lint task %s is already finished", task.Id, task.VersionLintTaskId)
		}
	} else {
		d.handleError(ctx, task, &exception.CustomError{
			Status:  http.StatusInternalServerError,
			Code:    exception.ValidationInternalError,
			Message: exception.ValidationInternalErrorMsg,
			Debug:   fmt.Sprintf("selected linter %s is not supported", task.Linter),
		}, time.Since(start).Milliseconds())
		return
	}
}

func (d docTaskProcessorImpl) lintDocumentWithAi(ctx context.Context, task entity.DocumentLintTask, operations []view.DocumentOperation,
	rulesetData view.AiRuleset) ([]view.ValidationIssue, int64, error) {

	operationIssues := make([][]issueWithResolvedPath, len(operations))
	operationStats := make([][]entity.AiLintOperationStats, len(operations))
	lintStart := time.Now()
	// TODO: consider limiting errgroup concurrency with g.SetLimit
	g, gCtx := errgroup.WithContext(ctx)
	for i, op := range operations {
		g.Go(func() error {
			operation, err := d.cl.GetOperationWithData(gCtx, task.PackageId, fmt.Sprintf("%s@%d", task.Version, task.Revision), view.RestApiType, op.OperationId)
			if err != nil {
				return fmt.Errorf("error getting operation %s: %w", op.OperationId, err)
			}

			log.Tracef("Linting operation %s via AI for doc %s (task id = %s) for package %s, version %s@%d. executorId=%s", op.OperationId, task.FileId, task.Id, task.PackageId, task.Version, task.Revision, task.ExecutorId)
			issues, requests, err := d.aiOasExecutor.LintOperationForDoc(gCtx, op.OperationId, string(operation.Data), rulesetData)
			operationIssues[i] = issues
			for attempt, request := range requests {
				stats := entity.AiLintOperationStats{OperationId: op.OperationId, Attempt: attempt + 1, AiRequestMetrics: request}
				if request.Status == entity.AiRequestStatusSuccess {
					stats.Issues = len(issues)
				}
				operationStats[i] = append(operationStats[i], stats)
			}
			if err != nil {
				return fmt.Errorf("error linting doc with AI: %w", err)
			}
			return nil
		})
	}
	err := g.Wait()

	var calcTimeMs int64
	lintDetails := entity.AiLintStageDetails{Operations: []entity.AiLintOperationStats{}}
	var lintRequests []entity.AiRequestMetrics
	for _, requests := range operationStats {
		for _, request := range requests {
			if request.ProviderAttempts > 0 {
				lintDetails.Operations = append(lintDetails.Operations, request)
				lintRequests = append(lintRequests, request.AiRequestMetrics)
				calcTimeMs += request.DurationMs
			}
		}
	}
	d.saveAiLintStats(task, entity.AiLintStageLint, lintStart, err, lintRequests, lintDetails)
	if err != nil {
		return nil, calcTimeMs, err
	}

	var issues []issueWithResolvedPath
	for _, opIssues := range operationIssues {
		issues = append(issues, opIssues...)
	}
	dedupStart := time.Now()
	deduplicated, dedupDetails, err := d.deduplicateDocumentIssues(ctx, task, issues)
	dedupRequests := make([]entity.AiRequestMetrics, 0, len(dedupDetails.Requests))
	for _, request := range dedupDetails.Requests {
		dedupRequests = append(dedupRequests, request.AiRequestMetrics)
	}
	d.saveAiLintStats(task, entity.AiLintStageDeduplication, dedupStart, err, dedupRequests, dedupDetails)
	calcTimeMs += time.Since(dedupStart).Milliseconds()
	return deduplicated, calcTimeMs, err
}

func (d docTaskProcessorImpl) saveAiLintStats(task entity.DocumentLintTask, stage entity.AiLintStage, start time.Time, stageErr error,
	requests []entity.AiRequestMetrics, details any) {
	stats, err := newAiLintStats(task, stage, d.aiOasExecutor.GetModel(), time.Since(start), stageErr, requests, details)
	if err != nil {
		log.Errorf("Failed to build AI lint stats for doc task %s: %s", task.Id, err)
		return
	}
	if err = d.aiLintStatsRepo.Save(context.Background(), stats); err != nil {
		log.Errorf("Failed to save AI lint stats for doc task %s: %s", task.Id, err)
	}
}

func (d docTaskProcessorImpl) deduplicateDocumentIssues(ctx context.Context, task entity.DocumentLintTask, issues []issueWithResolvedPath) ([]view.ValidationIssue, entity.AiDeduplicationStageDetails, error) {
	details := entity.AiDeduplicationStageDetails{Requests: []entity.AiDeduplicationRequestStats{}}
	unique, err := numberUniqueIssues(issues)
	if err != nil {
		return nil, details, err
	}
	groups, err := groupIssuesByResolvedPath(unique)
	if err != nil {
		return nil, details, err
	}
	var multiIssueGroups []issueGroup
	for _, group := range groups {
		if len(group.Issues) > 1 {
			multiIssueGroups = append(multiIssueGroups, group)
		}
	}
	details.IssuesIn, details.Groups, details.MultiIssueGroups = len(unique), len(groups), len(multiIssueGroups)

	log.Infof("AI linter issues for doc %s (task id = %s): %d found, %d after exact pre-deduplication; %d groups, %d of them singletons",
		task.FileId, task.Id, len(issues), len(unique), len(groups), len(groups)-len(multiIssueGroups))

	duplicates, requests, err := d.aiOasExecutor.DeduplicateIssues(ctx, multiIssueGroups)
	details.Requests = append(details.Requests, requests...)
	if err != nil {
		return nil, details, fmt.Errorf("failed to deduplicate issues: %w", err)
	}
	details.DuplicatesRemoved = len(duplicates)
	log.Infof("AI linter deduplication for doc %s (task id = %s): %d requests removed %d issues",
		task.FileId, task.Id, len(details.Requests), len(duplicates))

	return withoutDuplicates(unique, duplicates), details, nil
}

func (d docTaskProcessorImpl) getLinterVersion(linter view.Linter) string {
	switch linter {
	case view.SpectralLinter:
		return d.spectralExecutor.GetLinterVersion()
	case view.AiLinter:
		return d.aiOasExecutor.GetLinterVersion()
	default:
		return ""
	}
}

func (d docTaskProcessorImpl) saveLintResultFromCache(ctx context.Context, task entity.DocumentLintTask, docHash string, cached *entity.LintFileResult, lintTimeMs int64) {
	docEnt := entity.LintedDocument{
		PackageId:         task.PackageId,
		Version:           task.Version,
		Revision:          task.Revision,
		Slug:              task.FileSlug,
		FileId:            task.FileId,
		SpecificationType: task.APIType,
		RulesetId:         task.RulesetId,
		DataHash:          docHash,
		LintStatus:        view.StatusSuccess,
		LintDetails:       "",
	}

	lintFileResult := &entity.LintFileResult{
		DataHash:      docHash,
		RulesetId:     task.RulesetId,
		LinterVersion: cached.LinterVersion,
		Data:          cached.Data,
		Summary:       cached.Summary,
	}

	saved, err := d.docResultRepository.SaveLintResult(ctx, task.VersionLintTaskId, task.Id, view.StatusSuccess, "", "", lintTimeMs, docEnt, lintFileResult, task.ExecutorId)
	if err != nil {
		d.handleError(ctx, task, fmt.Errorf("failed to save cached lint result: %w", wrapDBError(err)), lintTimeMs)
		return
	}
	if !saved {
		log.Infof("Doc task %s is closed without a result: version lint task %s is already finished", task.Id, task.VersionLintTaskId)
	}
}

func newAiLintStats(task entity.DocumentLintTask, stage entity.AiLintStage, model string, duration time.Duration, err error,
	requests []entity.AiRequestMetrics, details any) (entity.AiLintStats, error) {
	serialised, marshalErr := json.Marshal(details)
	if marshalErr != nil {
		return entity.AiLintStats{}, fmt.Errorf("failed to marshal details of AI request stage %s: %w", stage, marshalErr)
	}
	status, errorMessage := entity.AiRequestStatusSuccess, ""
	if err != nil {
		status, errorMessage = entity.AiRequestStatusError, err.Error()
	}
	stats := entity.AiLintStats{
		Id:                 uuid.NewString(),
		DocumentLintTaskId: task.Id,
		PackageId:          task.PackageId,
		Version:            task.Version,
		Revision:           task.Revision,
		FileId:             task.FileId,
		Stage:              stage,
		Model:              model,
		Status:             status,
		ErrorClass:         classifyAiRequestError(err),
		ErrorMessage:       errorMessage,
		Requests:           len(requests),
		DurationMs:         duration.Milliseconds(),
		Details:            serialised,
		CreatedAt:          time.Now(),
	}
	if len(requests) > 0 {
		stats.Model = requests[0].Model
	}
	for _, request := range requests {
		if request.Usage != nil {
			stats.PromptTokens += request.Usage.PromptTokens
			stats.CompletionTokens += request.Usage.CompletionTokens
		}
	}
	return stats, nil
}

func newAiRequestMetrics(report client.RequestReport, estimatedPromptTokens int, err error) entity.AiRequestMetrics {
	metrics := entity.AiRequestMetrics{
		Model:                 report.Model,
		EstimatedPromptTokens: estimatedPromptTokens,
		FinishReason:          report.FinishReason,
		ProviderAttempts:      report.ProviderAttempts,
		Status:                entity.AiRequestStatusSuccess,
		ErrorClass:            classifyAiRequestError(err),
		DurationMs:            report.Duration.Milliseconds(),
	}
	if err != nil {
		metrics.Status = entity.AiRequestStatusError
		metrics.ErrorMessage = err.Error()
	}
	if report.Usage != nil {
		metrics.Usage = &entity.AiTokenUsage{
			PromptTokens:       report.Usage.PromptTokens,
			CompletionTokens:   report.Usage.CompletionTokens,
			ReasoningTokens:    report.Usage.ReasoningTokens,
			CachedPromptTokens: report.Usage.CachedPromptTokens,
		}
	}
	return metrics
}

func classifyAiRequestError(err error) entity.AiRequestErrorClass {
	if err == nil {
		return ""
	}
	if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
		return entity.AiRequestErrorClassCancelled
	}
	var customError *exception.CustomError
	if !errors.As(err, &customError) {
		return entity.AiRequestErrorClassOther
	}
	switch customError.Code {
	case exception.AiContextLengthExceeded:
		return entity.AiRequestErrorClassContextLength
	case exception.AiOutputLengthExceeded:
		return entity.AiRequestErrorClassOutputLength
	case exception.AiRequestRefused:
		return entity.AiRequestErrorClassRefusal
	case exception.AiRateLimitExceeded:
		return entity.AiRequestErrorClassRateLimit
	case exception.AiMalformedOutput, exception.AiInvalidDeduplicationResponse:
		return entity.AiRequestErrorClassValidation
	default:
		return entity.AiRequestErrorClassOther
	}
}
