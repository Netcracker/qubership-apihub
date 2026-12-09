package service

import (
	"context"
	"maps"
	"slices"
	"sort"
	"sync"

	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/client"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/entity"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/repository"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/view"
)

type inMemoryScore struct {
	mu     sync.Mutex
	row    *entity.VersionScore
	writes int
}

func (s *inMemoryScore) get() *entity.VersionScore {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.row == nil {
		return nil
	}
	return detachedScore(s.row)
}

func (s *inMemoryScore) replaceProcessId(validationProcessId string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.row.ValidationProcessId = validationProcessId
}

func (s *inMemoryScore) delete() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.row = nil
}

func (s *inMemoryScore) writeCount() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.writes
}

// A database read returns independent rows, so no map or slice is shared between the stored and the returned row.
func detachedScore(row *entity.VersionScore) *entity.VersionScore {
	detached := *row
	detached.Reasons = slices.Clone(row.Reasons)
	checks := &detached.ProcessDetails
	checks.Debug = slices.Clone(row.ProcessDetails.Debug)
	checks.PublicationIntegrity.Debug = slices.Clone(row.ProcessDetails.PublicationIntegrity.Debug)
	checks.BackwardsCompatibility.Debug = slices.Clone(row.ProcessDetails.BackwardsCompatibility.Debug)
	checks.QualityCheck.Debug = slices.Clone(row.ProcessDetails.QualityCheck.Debug)
	checks.BackwardsCompatibility.Details = maps.Clone(row.ProcessDetails.BackwardsCompatibility.Details)
	checks.QualityCheck.Details = maps.Clone(row.ProcessDetails.QualityCheck.Details)
	for apiType, entries := range checks.QualityCheck.Details {
		checks.QualityCheck.Details[apiType] = slices.Clone(entries)
	}
	if row.ProcessDetails.PublicationIntegrity.Details != nil {
		integrity := *row.ProcessDetails.PublicationIntegrity.Details
		checks.PublicationIntegrity.Details = &integrity
	}
	return &detached
}

type scoringRepoStub struct {
	scores     map[int]*inMemoryScore
	err        error
	beforeRead func(read int) error

	mu    sync.Mutex
	reads int
}

func (r *scoringRepoStub) GetScoringForVersion(_ context.Context, _ string, _ string, revision int) (*entity.VersionScore, error) {
	r.mu.Lock()
	r.reads++
	read := r.reads
	r.mu.Unlock()
	if r.beforeRead != nil {
		if err := r.beforeRead(read); err != nil {
			return nil, err
		}
	}
	if r.err != nil {
		return nil, r.err
	}
	score, ok := r.scores[revision]
	if !ok {
		return nil, nil
	}
	return score.get(), nil
}

type scoringTaskRepoStub struct {
	scores map[int]*inMemoryScore

	mu    sync.Mutex
	tasks map[string]*entity.VersionScoringTask
	free  []string

	scoringFailedErrs []error

	listedTasks        []entity.VersionScoringTask
	taskReads          map[string]int
	incCalls           map[string]int
	beforeGetTask      func() error
	beforeInc          func() error
	beforeComplete     func() error
	updateScoreFault   func() (refused bool, err error)
	updateQualityFault func() (refused bool, err error)
}

func detachedTask(task *entity.VersionScoringTask) entity.VersionScoringTask {
	detached := *task
	detached.HandledDocTaskIds = slices.Clone(task.HandledDocTaskIds)
	if task.LastAttemptErrors != nil {
		errs := *task.LastAttemptErrors
		detached.LastAttemptErrors = &errs
	}
	return detached
}

func (r *scoringTaskRepoStub) setOwner(taskId string, executorId string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.tasks[taskId].ExecutorId = executorId
}

func (r *scoringTaskRepoStub) taskReadCount(taskId string) int {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.taskReads[taskId]
}

func (r *scoringTaskRepoStub) incCallCount(taskId string) int {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.incCalls[taskId]
}

func (r *scoringTaskRepoStub) task(id string) entity.VersionScoringTask {
	r.mu.Lock()
	defer r.mu.Unlock()
	return detachedTask(r.tasks[id])
}

func (r *scoringTaskRepoStub) ClaimFreeScoringTask(_ context.Context, executorId string) (*entity.VersionScoringTask, bool, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if len(r.free) == 0 {
		return nil, false, nil
	}
	task := r.tasks[r.free[0]]
	r.free = r.free[1:]
	if task.Status == view.TaskStatusProcessing {
		task.RestartCount++
		task.LastAttemptErrors = nil
	}
	task.Status = view.TaskStatusProcessing
	task.ExecutorId = executorId
	claimed := detachedTask(task)
	return &claimed, claimed.RestartCount >= repository.MaxScoringTaskRestarts, nil
}

func (r *scoringTaskRepoStub) GetProcessingTasks(_ context.Context, executorId string) ([]entity.VersionScoringTask, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.listedTasks != nil {
		return r.listedTasks, nil
	}
	var result []entity.VersionScoringTask
	for _, task := range r.tasks {
		if task.ExecutorId == executorId && task.Status == view.TaskStatusProcessing {
			result = append(result, detachedTask(task))
		}
	}
	sort.Slice(result, func(i, j int) bool { return result[i].Id < result[j].Id })
	return result, nil
}

func (r *scoringTaskRepoStub) GetProcessingTask(_ context.Context, taskId string, executorId string) (*entity.VersionScoringTask, error) {
	if r.beforeGetTask != nil {
		if err := r.beforeGetTask(); err != nil {
			return nil, err
		}
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.taskReads == nil {
		r.taskReads = map[string]int{}
	}
	r.taskReads[taskId]++
	task := r.ownedLocked(taskId, executorId)
	if task == nil {
		return nil, nil
	}
	found := detachedTask(task)
	return &found, nil
}

func (r *scoringTaskRepoStub) RefreshLeases(_ context.Context, _ string) error {
	return nil
}

func (r *scoringTaskRepoStub) ownedLocked(taskId string, executorId string) *entity.VersionScoringTask {
	task, ok := r.tasks[taskId]
	if !ok || task.ExecutorId != executorId || task.Status != view.TaskStatusProcessing {
		return nil
	}
	return task
}

func (r *scoringTaskRepoStub) RecordAttemptFailure(ctx context.Context, taskId string, executorId string, details string, errorKind view.ErrorKind, lastErrors *entity.ScoringAttemptErrors) (bool, error) {
	r.mu.Lock()
	if r.incCalls == nil {
		r.incCalls = map[string]int{}
	}
	r.incCalls[taskId]++
	r.mu.Unlock()
	// go-pg fails a statement with an expired context. The stub refuses it instead, so a test that passes the wrong
	// context sees no recorded failure rather than an endless retry.
	if ctx.Err() != nil {
		return false, nil
	}
	if r.beforeInc != nil {
		if err := r.beforeInc(); err != nil {
			return false, err
		}
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	task := r.ownedLocked(taskId, executorId)
	if task == nil {
		return false, nil
	}
	task.RestartCount++
	task.Details = details
	task.ErrorKind = errorKind
	if lastErrors != nil {
		copied := *lastErrors
		task.LastAttemptErrors = &copied
	} else {
		task.LastAttemptErrors = nil
	}
	return true, nil
}

func (r *scoringTaskRepoStub) CloseLostTask(_ context.Context, taskId string, executorId string, details string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if task := r.ownedLocked(taskId, executorId); task != nil {
		task.Status = view.TaskStatusError
		task.Details = details
	}
	return nil
}

func (r *scoringTaskRepoStub) withOwnedScore(task entity.VersionScoringTask, write func(row *entity.VersionScore, owned *entity.VersionScoringTask) error) (bool, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	owned := r.ownedLocked(task.Id, task.ExecutorId)
	if owned == nil || owned.RestartCount != task.RestartCount {
		return false, nil
	}
	score, ok := r.scores[task.Revision]
	if !ok {
		return false, nil
	}
	score.mu.Lock()
	defer score.mu.Unlock()
	if score.row == nil || score.row.ValidationProcessId != task.ValidationProcessId {
		return false, nil
	}
	row := detachedScore(score.row)
	if err := write(row, owned); err != nil {
		return false, err
	}
	score.row = detachedScore(row)
	score.writes++
	return true, nil
}

func (r *scoringTaskRepoStub) UpdatePublicationIntegrity(_ context.Context, task entity.VersionScoringTask, check view.PublicationIntegrityCheck) (bool, error) {
	if r.updateScoreFault != nil {
		if refused, err := r.updateScoreFault(); refused || err != nil {
			return false, err
		}
	}
	return r.withOwnedScore(task, func(row *entity.VersionScore, _ *entity.VersionScoringTask) error {
		row.ProcessDetails.PublicationIntegrity = check
		return nil
	})
}

func (r *scoringTaskRepoStub) UpdateBackwardsCompatibility(_ context.Context, task entity.VersionScoringTask, check view.BackwardsCompatibilityCheck) (bool, error) {
	if r.updateScoreFault != nil {
		if refused, err := r.updateScoreFault(); refused || err != nil {
			return false, err
		}
	}
	return r.withOwnedScore(task, func(row *entity.VersionScore, _ *entity.VersionScoringTask) error {
		row.ProcessDetails.BackwardsCompatibility = check
		return nil
	})
}

func (r *scoringTaskRepoStub) UpdateQualityCheck(_ context.Context, task entity.VersionScoringTask, handledDocTaskIds []string, check view.QualityCheck) (bool, error) {
	if r.updateQualityFault != nil {
		if refused, err := r.updateQualityFault(); refused || err != nil {
			return false, err
		}
	}
	return r.withOwnedScore(task, func(row *entity.VersionScore, owned *entity.VersionScoringTask) error {
		row.ProcessDetails.QualityCheck = check
		owned.HandledDocTaskIds = slices.Clone(handledDocTaskIds)
		return nil
	})
}

func (r *scoringTaskRepoStub) CompleteScoring(_ context.Context, task entity.VersionScoringTask, score entity.VersionScore, details string, errorKind view.ErrorKind) (bool, error) {
	if r.beforeComplete != nil {
		if err := r.beforeComplete(); err != nil {
			return false, err
		}
	}
	return r.withOwnedScore(task, func(row *entity.VersionScore, owned *entity.VersionScoringTask) error {
		row.Status = score.Status
		row.Reasons = score.Reasons
		row.ProcessDetails = score.ProcessDetails
		owned.Status = view.TaskStatus(score.ProcessDetails.ProcessStatus)
		owned.Details = details
		owned.ErrorKind = errorKind
		return nil
	})
}

func (r *scoringTaskRepoStub) ScoringFailed(_ context.Context, task entity.VersionScoringTask, score entity.VersionScore, details string, errorKind view.ErrorKind) (bool, error) {
	return r.withOwnedScore(task, func(row *entity.VersionScore, owned *entity.VersionScoringTask) error {
		if len(r.scoringFailedErrs) > 0 {
			err := r.scoringFailedErrs[0]
			r.scoringFailedErrs = r.scoringFailedErrs[1:]
			return err
		}
		row.Status = score.Status
		row.Reasons = score.Reasons
		row.ProcessDetails = score.ProcessDetails
		owned.Status = view.TaskStatusError
		owned.Details = details
		owned.ErrorKind = errorKind
		return nil
	})
}

type apihubClientStub struct {
	client.ApihubClient

	getVersion        func(ctx context.Context, packageId, version string) (*view.VersionContent, error)
	getVersionChanges func(page int) (*view.VersionChangesView, error)
	getOperationsList func(version string, page int) (*view.CommonOperations, error)

	mu       sync.Mutex
	requests map[string]int
}

func (c *apihubClientStub) countRequest(version string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.requests == nil {
		c.requests = map[string]int{}
	}
	c.requests[version]++
}

func (c *apihubClientStub) requestCount(version string) int {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.requests[version]
}

func (c *apihubClientStub) GetVersion(ctx context.Context, id, version string, _ bool, _ bool) (*view.VersionContent, error) {
	c.countRequest(version)
	return c.getVersion(ctx, id, version)
}

func (c *apihubClientStub) GetVersionChanges(_ context.Context, _ string, version string, _ string, _ string, _ string, _ int, page int) (*view.VersionChangesView, error) {
	c.countRequest(version)
	if c.getVersionChanges == nil {
		return &view.VersionChangesView{}, nil
	}
	return c.getVersionChanges(page)
}

func (c *apihubClientStub) GetOperationsList(_ context.Context, _ string, version string, _ view.OpApiType, req view.OperationListRequest) (*view.CommonOperations, error) {
	c.countRequest(version)
	if c.getOperationsList == nil {
		return &view.CommonOperations{}, nil
	}
	return c.getOperationsList(version, req.Page)
}

type versionLintTaskRepoStub struct {
	repository.VersionLintTaskRepository

	tasks      map[string]*entity.VersionLintTask
	beforeRead func() error

	mu    sync.Mutex
	reads map[string]int
}

func (r *versionLintTaskRepoStub) readCount(validationProcessId string) int {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.reads[validationProcessId]
}

func (r *versionLintTaskRepoStub) GetTaskByValidationProcessId(_ context.Context, validationProcessId string) (*entity.VersionLintTask, error) {
	r.mu.Lock()
	if r.reads == nil {
		r.reads = map[string]int{}
	}
	r.reads[validationProcessId]++
	r.mu.Unlock()
	if validationProcessId == testValidationProcessId && r.beforeRead != nil {
		if err := r.beforeRead(); err != nil {
			return nil, err
		}
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, task := range r.tasks {
		if task.ValidationProcessId == validationProcessId {
			copied := *task
			return &copied, nil
		}
	}
	return nil, nil
}

type docLintTaskRepoStub struct {
	repository.DocLintTaskRepository

	tasks []entity.DocumentLintTask

	mu sync.Mutex
}

func (r *docLintTaskRepoStub) setTasks(tasks []entity.DocumentLintTask) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.tasks = tasks
}

func (r *docLintTaskRepoStub) GetDocTasksForVersionTasks(_ context.Context, verTaskIds []string) ([]entity.DocumentLintTask, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	var result []entity.DocumentLintTask
	for _, task := range r.tasks {
		for _, id := range verTaskIds {
			if task.VersionLintTaskId == id {
				result = append(result, task)
			}
		}
	}
	return result, nil
}

type versionResultRepoStub struct {
	repository.VersionResultRepository

	docs  []entity.LintedDocument
	reads int
}

func (r *versionResultRepoStub) GetVersionAndDocsSummary(_ context.Context, _ string, _ string, _ int) (*entity.LintedVersion, []entity.LintedDocument, error) {
	r.reads++
	if len(r.docs) == 0 {
		return nil, nil, nil
	}
	return &entity.LintedVersion{}, r.docs, nil
}

type lintResultKey struct {
	dataHash  string
	rulesetId string
}

type lintResultRepoStub struct {
	repository.LintResultRepository

	summaries map[lintResultKey]map[string]interface{}
	err       error
	reads     int
}

func (r *lintResultRepoStub) GetLintResultSummary(_ context.Context, dataHash string, rulesetId string) (*entity.LintFileResultSummary, error) {
	r.reads++
	if r.err != nil {
		return nil, r.err
	}
	summary, ok := r.summaries[lintResultKey{dataHash: dataHash, rulesetId: rulesetId}]
	if !ok {
		return nil, nil
	}
	return &entity.LintFileResultSummary{DataHash: dataHash, RulesetId: rulesetId, Summary: summary}, nil
}

type rulesetRepoStub struct {
	repository.RulesetRepository

	rulesets map[string]entity.Ruleset
	reads    int
}

func (r *rulesetRepoStub) GetRulesetById(_ context.Context, id string) (*entity.Ruleset, error) {
	r.reads++
	ruleset, ok := r.rulesets[id]
	if !ok {
		return nil, nil
	}
	return &ruleset, nil
}

type linterConfigServiceStub struct {
	LinterConfigService

	optional map[view.Linter]bool
}

func (s *linterConfigServiceStub) IsLinterOptional(linter view.Linter) bool {
	return s.optional[linter]
}
