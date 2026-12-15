package service

import (
	"context"
	"fmt"
	"net/http"
	"runtime/debug"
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
)

const versionTaskHeartbeatInterval = 5 * time.Second

type VersionTaskProcessor interface {
	StartVersionLintTask(taskId string) error
}

func NewVersionTaskProcessor(verRepo repository.VersionLintTaskRepository, docRepo repository.DocLintTaskRepository, cl client.ApihubClient, linterSelectorService LinterSelectorService, linterConfigService LinterConfigService, executorId string, docTaskNotify chan<- struct{}, versionTaskNotify <-chan struct{}) VersionTaskProcessor {
	svc := &versionTaskProcessorImpl{
		verRepo:               verRepo,
		docRepo:               docRepo,
		cl:                    cl,
		linterSelectorService: linterSelectorService,
		linterConfigService:   linterConfigService,
		executorId:            executorId,
		docTaskNotify:         docTaskNotify,
		versionTaskNotify:     versionTaskNotify,
	}

	utils.SafeAsync(func() {
		svc.acquireFreeTasks()
	})

	utils.SafeAsync(func() {
		svc.checkDocReady()
	})

	return svc
}

type versionTaskProcessorImpl struct {
	verRepo               repository.VersionLintTaskRepository
	docRepo               repository.DocLintTaskRepository
	cl                    client.ApihubClient
	linterSelectorService LinterSelectorService
	linterConfigService   LinterConfigService
	executorId            string
	docTaskNotify         chan<- struct{}
	versionTaskNotify     <-chan struct{}
}

func (v versionTaskProcessorImpl) StartVersionLintTask(taskId string) error {
	utils.SafeAsync(func() {
		v.processVersionLintTask(taskId)
	})
	return nil
}

func (v versionTaskProcessorImpl) processVersionLintTask(taskId string) {
	log.Debugf("Start processing version Lint task %s", taskId)
	start := time.Now()

	ctx := secctx.MakeSysadminContext(context.Background())

	task, err := v.verRepo.GetTaskById(ctx, taskId)
	if err != nil {
		log.Errorf("Failed to get task by id %s: %s", taskId, err)
		return
	}
	if task == nil {
		log.Warnf("Version lint task %s not found", taskId)
		return
	}
	if task.ExecutorId != v.executorId {
		log.Errorf("Version lint task id=%s executorId=%s does not match current executorId=%s", taskId, task.ExecutorId, v.executorId)
		return
	}

	defer func() {
		if r := recover(); r != nil {
			log.Errorf("Version lint task %s failed with panic: %v\n%s", taskId, r, debug.Stack())
			v.handleOwnedTaskFailed(ctx, *task, &exception.CustomError{
				Status:  http.StatusInternalServerError,
				Code:    exception.ValidationInternalError,
				Message: exception.ValidationInternalErrorMsg,
				Debug:   fmt.Sprintf("panic: %v", r),
			})
		}
	}()

	// Keeps the lease while the documents are loaded, so another executor does not claim the task and fan out
	// a second set of document tasks.
	stopHeartbeat := make(chan struct{})
	defer close(stopHeartbeat)
	utils.SafeAsync(func() {
		t := time.NewTicker(versionTaskHeartbeatInterval)
		defer t.Stop()
		for {
			select {
			case <-stopHeartbeat:
				return
			case <-t.C:
				if err := v.verRepo.UpdateLastActive(ctx, taskId, v.executorId); err != nil {
					log.Errorf("Failed to update last_active of version lint task %s: %s", taskId, err)
				}
			}
		}
	})

	version := fmt.Sprintf("%s@%d", task.Version, task.Revision)

	docs, err := v.cl.GetVersionDocuments(ctx, task.PackageId, version)
	if err != nil {
		v.handleOwnedTaskFailed(ctx, *task, fmt.Errorf("failed to get version documents: %w", err))
		return
	}
	if docs == nil {
		v.handleOwnedTaskFailed(ctx, *task, &exception.CustomError{
			Status:    http.StatusNotFound,
			Code:      exception.ApihubResourceNotFound,
			Message:   exception.ApihubResourceNotFoundMsg,
			Debug:     fmt.Sprintf("version documents not found for package %s, version %s", task.PackageId, version),
			Retriable: true,
		})
		return
	}

	typeToLinters := make(map[view.ApiType][]view.LinterAndRuleset)
	for _, doc := range docs.Documents {
		_, exists := typeToLinters[doc.Type]
		if !exists {
			lr := v.linterSelectorService.SelectLintersAndRuleset(ctx, doc.Type, task.PackageId)
			if linters, ok := typeToLinters[doc.Type]; ok {
				linters = append(linters, lr...)
				typeToLinters[doc.Type] = linters
			} else {
				typeToLinters[doc.Type] = lr
			}
		}
	}

	var docTasks []entity.DocumentLintTask

	for _, doc := range docs.Documents {
		linters := typeToLinters[doc.Type]

		for _, lr := range linters {
			status := view.TaskStatusNotStarted
			details := ""
			executorId := ""
			var errorKind view.ErrorKind

			if lr.Err != nil {
				status = view.TaskStatusError
				details = exception.FormatErrorWithDebug(lr.Err)
				executorId = v.executorId
				errorKind = ClassifyError(lr.Err)
			}

			if lr.Linter == view.UnknownLinter {
				if lr.Err != nil {
					v.handleOwnedTaskFailed(ctx, *task, fmt.Errorf("failed to select linter: %w", lr.Err))
					return
				}
				log.Infof("Skipping document %s for [ %s | %s ] with unsupported api type: %s", doc.Slug, task.PackageId, task.Version, doc.Type)
				continue
			}

			if lr.RulesetId == "" {
				status = view.TaskStatusError
				details = fmt.Sprintf("No suitable ruleset was found. Linter=%s", lr.Linter)
				executorId = v.executorId
				errorKind = view.ErrorKindNotRetriable
			}

			docTaskEnt := entity.DocumentLintTask{
				Id:                uuid.NewString(),
				VersionLintTaskId: taskId,
				PackageId:         task.PackageId,
				Version:           task.Version,
				Revision:          task.Revision,
				FileId:            doc.FileId,
				FileSlug:          doc.Slug,
				APIType:           doc.Type,
				Linter:            lr.Linter,
				RulesetId:         lr.RulesetId,
				Status:            status,
				Details:           details,
				CreatedAt:         time.Now(),
				ExecutorId:        executorId,
				LastActive:        nil,
				RestartCount:      0,
				Priority:          0,
				LintTimeMs:        0,
				Recalculate:       task.Recalculate,
				ErrorKind:         errorKind,
			}

			docTasks = append(docTasks, docTaskEnt)
		}
	}

	if len(docTasks) == 0 {
		completed, err := v.verRepo.CompleteOwnedLint(ctx, task.Id, v.executorId, view.VersionStatusSuccess, "No linted documents")
		if err != nil {
			v.handleOwnedTaskFailed(ctx, *task, wrapDBError(err))
			return
		}
		if !completed {
			log.Infof("Version lint task %s was not completed: executor %s no longer owns it", taskId, v.executorId)
			return
		}

		log.Infof("Version lint task for [ %s | %s ] (id = %s) processing finished, no suitable documents to lint", task.PackageId, task.Version, taskId)
		return
	}

	saved, err := v.docRepo.SaveDocTasksAndUpdVer(ctx, docTasks, taskId, v.executorId)
	if err != nil {
		v.handleOwnedTaskFailed(ctx, *task, fmt.Errorf("failed to save doc tasks: %w", wrapDBError(err)))
		return
	}
	if !saved {
		log.Infof("Doc tasks of version lint task %s were not saved: executor %s no longer owns it", taskId, v.executorId)
		return
	}

	// Signal doc task processor to wake up and start processing immediately
	select {
	case v.docTaskNotify <- struct{}{}:
	default:
		// channel full or no receiver - worker will pick up on next tick
	}

	log.Infof("Version lint task for [ %s | %s ] (id = %s) is processed, %d doc lint task(s) created. Processing time = %dms", task.PackageId, task.Version, taskId, len(docTasks), time.Since(start).Milliseconds())
}

func (v versionTaskProcessorImpl) acquireFreeTasks() {
	t := time.NewTicker(time.Second * 5)
	defer t.Stop()

	running := atomic.Bool{}
	for {
		if running.Load() {
			log.Tracef("versionTaskProcessorImpl: ticker skipped, running")
			<-t.C
			continue
		}

		select {
		case <-t.C:
			// periodic poll
		case <-v.versionTaskNotify:
			// interrupt sleep and start processing immediately when version lint task is created
			log.Tracef("versionTaskProcessorImpl: woken by version task notify")
		}

		// Set before the goroutine starts, so a second signal does not start a second loop.
		running.Store(true)
		utils.SafeAsync(func() {
			defer running.Store(false)
			for {
				moreWork := v.processTask()
				if moreWork == false {
					break
				}
				log.Tracef("versionTaskProcessorImpl: keep on running")
			}
		})
	}
}

func (v versionTaskProcessorImpl) processTask() bool {
	ctx := context.Background()
	task, err := v.verRepo.FindFreeVersionTask(ctx, v.executorId)
	if err != nil {
		log.Errorf("Failed to find free version task: %s", err)
		return false
	}
	if task != nil {
		v.processVersionLintTask(task.Id)
		return true
	}
	return false
}

func (v versionTaskProcessorImpl) checkDocReady() {
	t := time.NewTicker(time.Second * 5)
	ctx := secctx.MakeSysadminContext(context.Background())

	for range t.C {
		verLintTasks, err := v.verRepo.GetWaitingForDocTasks(ctx, v.executorId)
		if err != nil {
			log.Errorf("Failed to get version tasks in waiting for docs status: %s", err)
			continue
		}
		if len(verLintTasks) == 0 {
			continue
		}
		var verTaskIds []string

		for _, task := range verLintTasks {
			verTaskIds = append(verTaskIds, task.Id)
		}

		docLintTasks, err := v.docRepo.GetDocTasksForVersionTasks(ctx, verTaskIds)
		if err != nil {
			log.Errorf("Failed to get doc lint tasks for readiness check: %s", err)
			continue
		}

		// don't expect many entries, so just iterating
		for _, verLintTask := range verLintTasks {
			var numSucceed int
			var numFailed int
			var numFailedRetriable int
			var numFailedOptional int
			var numNotReady int
			for _, docLintTask := range docLintTasks {
				if docLintTask.VersionLintTaskId != verLintTask.Id {
					continue
				}
				switch docLintTask.Status {
				case view.TaskStatusSuccess:
					numSucceed++
					break
				case view.TaskStatusError:
					// Optional linters are non-blocking: their execution failures are recorded (see
					// linted_document) but must not fail the version validation result.
					if v.linterConfigService.IsLinterOptional(docLintTask.Linter) {
						numFailedOptional++
					} else {
						numFailed++
						if docLintTask.ErrorKind == view.ErrorKindRetriable {
							numFailedRetriable++
						}
					}
					break
				case view.TaskStatusNotStarted, view.TaskStatusProcessing:
					numNotReady++
					break
				default:
					log.Warnf("handleDocReady(): unexpected doc lint task status: %s", docLintTask.Status)
					break
				}
			}
			if numNotReady > 0 {
				// version task is not ready yet
				err = v.verRepo.UpdateLastActive(ctx, verLintTask.Id, v.executorId)
				if err != nil {
					log.Errorf("Failed to update version lint task %s status to %s: %v", verLintTask.Id, view.TaskStatusWaitingForDocs, err)
					continue
				}
			} else {
				// version task is ready
				if numFailedOptional > 0 {
					log.Infof("Version lint (task = %s) has %d optional linter doc task(s) failed; not affecting validation result", verLintTask.Id, numFailedOptional)
				}

				lintStatus := view.VersionStatusSuccess
				lintDetails := ""
				var lintErrorKind view.ErrorKind
				if numFailed > 0 {
					lintStatus = view.VersionStatusError
					lintDetails = fmt.Sprintf("%d doc task(s) failed", numFailed)
					if numFailed == numFailedRetriable {
						lintErrorKind = view.ErrorKindRetriable
					} else {
						lintErrorKind = view.ErrorKindNotRetriable
					}
				}

				completed, err := v.verRepo.CompleteWaitingLint(ctx, verLintTask.Id, lintStatus, lintDetails, lintErrorKind)
				if err != nil {
					v.handleWaitingTaskFailed(ctx, verLintTask, wrapDBError(err), numFailed != numFailedRetriable)
					continue
				}
				if !completed {
					log.Debugf("Version lint task %s was not completed: it is no longer waiting for docs or a doc task is running", verLintTask.Id)
					continue
				}
				if numFailed > 0 {
					log.Infof("Version lint (task = %s) is failed because of failed doc tasks", verLintTask.Id)
				} else {
					log.Infof("Version lint (task = %s) successfully completed", verLintTask.Id)
				}
			}
		}
	}
}

func (v versionTaskProcessorImpl) handleOwnedTaskFailed(ctx context.Context, verLintTask entity.VersionLintTask, taskErr error) {
	errorKind := ClassifyError(taskErr)
	detailed := exception.FormatErrorWithDebug(taskErr)
	if verLintTask.RestartCount >= 2 {
		log.Errorf("Failed to process version task %s with status = %s: %s. No more retries.", verLintTask.Id, verLintTask.Status, detailed)
		failed, updErr := v.verRepo.FailOwnedLint(ctx, verLintTask.Id, v.executorId, fmt.Sprintf("failed to save version lint finished status: %s", detailed), fmt.Sprintf("failed to save version lint finished status: %s", taskErr), errorKind)
		if updErr != nil {
			log.Errorf("Failed to update version lint task %s status to %s: %v", verLintTask.Id, view.TaskStatusError, updErr)
			return
		}
		if !failed {
			log.Infof("Version lint task %s was not failed: executor %s no longer owns it", verLintTask.Id, v.executorId)
		}
		return
	}
	log.Errorf("Failed to process version task %s with status = %s: %s. Going to retry.", verLintTask.Id, verLintTask.Status, detailed)
	owned, updErr := v.verRepo.RestartOwnedLint(ctx, verLintTask.Id, v.executorId, detailed, errorKind)
	if updErr != nil {
		log.Errorf("Failed to increment version lint task %s restart count : %v", verLintTask.Id, updErr)
		return
	}
	if !owned {
		log.Infof("Restart count of version lint task %s was not incremented: executor %s no longer owns it", verLintTask.Id, v.executorId)
	}
}

func (v versionTaskProcessorImpl) handleWaitingTaskFailed(ctx context.Context, verLintTask entity.VersionLintTask, taskErr error, hasNonRetriableRequiredFailure bool) {
	errorKind := ClassifyError(taskErr)
	if hasNonRetriableRequiredFailure {
		errorKind = view.ErrorKindNotRetriable
	}
	detailed := exception.FormatErrorWithDebug(taskErr)
	if verLintTask.RestartCount >= 2 {
		log.Errorf("Failed to process version task %s with status = %s: %s. No more retries.", verLintTask.Id, verLintTask.Status, detailed)
		failed, updErr := v.verRepo.FailWaitingLint(ctx, verLintTask.Id, fmt.Sprintf("failed to save version lint finished status: %s", detailed), fmt.Sprintf("failed to save version lint finished status: %s", taskErr), errorKind)
		if updErr != nil {
			log.Errorf("Failed to update version lint task %s status to %s: %v", verLintTask.Id, view.TaskStatusError, updErr)
			return
		}
		if !failed {
			log.Debugf("Version lint task %s was not failed: it is no longer waiting for docs or a doc task is running", verLintTask.Id)
		}
		return
	}
	log.Errorf("Failed to process version task %s with status = %s: %s. Going to retry.", verLintTask.Id, verLintTask.Status, detailed)
	waiting, updErr := v.verRepo.IncWaitingRestartCount(ctx, verLintTask.Id)
	if updErr != nil {
		log.Errorf("Failed to increment version lint task %s restart count : %v", verLintTask.Id, updErr)
		return
	}
	if !waiting {
		log.Debugf("Restart count of version lint task %s was not incremented: it is no longer waiting for docs", verLintTask.Id)
	}
}
