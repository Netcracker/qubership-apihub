package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/db"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/entity"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/exception"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/view"
	"github.com/go-pg/pg/v10"
	log "github.com/sirupsen/logrus"
)

type ValidationProcessRepository interface {
	CreateProcess(ctx context.Context, process entity.VersionValidationProcess, lintTask entity.VersionLintTask, scoringTask entity.VersionScoringTask) error
	FinishCompletedProcesses(ctx context.Context) error
	GetQueuedRevisions(ctx context.Context) ([]entity.VersionValidationProcess, error)
	StartNextProcess(ctx context.Context, packageId string, version string, revision int) (started bool, err error)
	FindRetryCandidateProcessIds(ctx context.Context, maxAttempts int, retryDelay time.Duration, maxAge time.Duration, limit int) ([]string, error)
	StartProcessRetry(ctx context.Context, processId string, maxAttempts int, retryDelay time.Duration, optionalLinters []view.Linter) (started bool, err error)
}

func NewValidationProcessRepository(cp db.ConnectionProvider) ValidationProcessRepository {
	return &validationProcessRepositoryImpl{cp: cp}
}

type validationProcessRepositoryImpl struct {
	cp db.ConnectionProvider
}

func (r *validationProcessRepositoryImpl) CreateProcess(ctx context.Context, process entity.VersionValidationProcess, lintTask entity.VersionLintTask, scoringTask entity.VersionScoringTask) error {
	return r.cp.GetConnection().RunInTransaction(ctx, func(tx *pg.Tx) error {
		if _, err := tx.Model(&process).Insert(); err != nil {
			return fmt.Errorf("failed to insert validation process: %w", err)
		}

		_, err := tx.Model(&lintTask).Insert()
		if err != nil {
			var pgerr pg.Error
			if errors.As(err, &pgerr) {
				if pgerr.Field('C') == "23505" && strings.Contains(err.Error(), "version_lint_task_event_id_unique") { // ERROR #23505 duplicate key value violates unique constraint "version_lint_task_event_id_unique"
					return &exception.CustomError{
						Status:  http.StatusInternalServerError,
						Code:    exception.DuplicateEvent,
						Message: exception.DuplicateEventMsg,
						Params:  map[string]interface{}{"event_id": lintTask.EventId},
					}
				}
			}
			return err
		}

		if _, err = tx.Model(&scoringTask).Insert(); err != nil {
			return fmt.Errorf("failed to insert scoring task: %w", err)
		}
		return nil
	})
}

// The subquery locks the processes in id order and skips those another pod holds, so the workers of all pods run this
// statement at the same time without waiting for each other.
func (r *validationProcessRepositoryImpl) FinishCompletedProcesses(ctx context.Context) error {
	_, err := r.cp.GetConnection().ExecContext(ctx, `update version_validation_process r
		set status = case when l.status = ? and s.status = ? then ? else ? end,
			finished_at = now(),
			error_kind = case
				when l.status = ? and s.status = ? then null
				when l.error_kind = ? or s.error_kind = ? then ?
				when l.error_kind = ? or s.error_kind = ? then ?
				else ?
			end
		from version_lint_task l, version_scoring_task s
		where l.validation_process_id = r.id and s.validation_process_id = r.id
			and r.id in (select c.id
				from version_validation_process c
				where c.status = ?
					and exists (select 1
						from version_lint_task cl
						where cl.validation_process_id = c.id and cl.status in (?, ?))
					and exists (select 1
						from version_scoring_task cs
						where cs.validation_process_id = c.id and cs.status in (?, ?))
				order by c.id
				for update skip locked)`,
		view.TaskStatusSuccess, view.TaskStatusSuccess, view.ValidationProcessSuccess, view.ValidationProcessError,
		view.TaskStatusSuccess, view.TaskStatusSuccess,
		view.ErrorKindNotRetriable, view.ErrorKindNotRetriable, view.ErrorKindNotRetriable,
		view.ErrorKindRetriable, view.ErrorKindRetriable, view.ErrorKindRetriable,
		view.ErrorKindNotRetriable,
		view.ValidationProcessProcessing,
		view.TaskStatusSuccess, view.TaskStatusError,
		view.TaskStatusSuccess, view.TaskStatusError)
	if err != nil {
		return fmt.Errorf("failed to finish completed validation processes: %w", err)
	}
	return nil
}

func (r *validationProcessRepositoryImpl) GetQueuedRevisions(ctx context.Context) ([]entity.VersionValidationProcess, error) {
	var result []entity.VersionValidationProcess
	_, err := r.cp.GetConnection().QueryContext(ctx, &result, `select distinct package_id, version, revision
		from version_validation_process
		where status = ?`,
		view.ValidationProcessNotStarted)
	if err != nil {
		return nil, fmt.Errorf("failed to get revisions with queued validation processes: %w", err)
	}
	return result, nil
}

// A unique violation means that another pod has just started a process of the revision. The transaction is unusable
// after it, so nothing else runs in it.
func (r *validationProcessRepositoryImpl) StartNextProcess(ctx context.Context, packageId string, version string, revision int) (bool, error) {
	started := false
	err := r.cp.GetConnection().RunInTransaction(ctx, func(tx *pg.Tx) error {
		// Take locks in the order process row, score row, processing slot — matching StartProcessRetry.
		var processId string
		_, err := tx.QueryOne(pg.Scan(&processId), `select r.id
			from version_validation_process r
			where r.package_id = ? and r.version = ? and r.revision = ?
				and r.status = ?
				and not exists (select 1
					from version_validation_process a
					where a.package_id = r.package_id and a.version = r.version and a.revision = r.revision
						and a.status = ?)
				and not exists (select 1
					from version_validation_process e
					where e.package_id = r.package_id and e.version = r.version and e.revision = r.revision
						and e.status = ?
						and (e.created_at, e.id) < (r.created_at, r.id))
			for update of r skip locked`,
			packageId, version, revision,
			view.ValidationProcessNotStarted,
			view.ValidationProcessProcessing,
			view.ValidationProcessNotStarted)
		if err != nil {
			if errors.Is(err, pg.ErrNoRows) {
				return nil
			}
			return err
		}

		if _, err := tx.Exec(`select 1 from version_score where package_id = ? and version = ? and revision = ? for update`,
			packageId, version, revision); err != nil {
			return fmt.Errorf("failed to lock the score of [ %s | %s@%d ]: %w", packageId, version, revision, err)
		}

		res, err := tx.Exec(`update version_validation_process r
			set status = ?
			where r.id = ?
				and not exists (select 1
					from version_validation_process a
					where a.package_id = r.package_id and a.version = r.version and a.revision = r.revision
						and a.status = ?)
				and not exists (select 1
					from version_validation_process e
					where e.package_id = r.package_id and e.version = r.version and e.revision = r.revision
						and e.status = ?
						and (e.created_at, e.id) < (r.created_at, r.id))`,
			view.ValidationProcessProcessing,
			processId,
			view.ValidationProcessProcessing,
			view.ValidationProcessNotStarted)
		if err != nil {
			return err
		}
		if res.RowsAffected() == 0 {
			return nil
		}

		processDetails, err := json.Marshal(view.ScoringProcessDetails{
			ProcessStatus:          view.ScoringProcessProcessing,
			PublicationIntegrity:   view.PublicationIntegrityCheck{ProcessStatus: view.ScoringProcessNotStarted},
			BackwardsCompatibility: view.BackwardsCompatibilityCheck{ProcessStatus: view.ScoringProcessNotStarted},
			QualityCheck:           view.QualityCheck{ProcessStatus: view.ScoringProcessNotStarted},
		})
		if err != nil {
			return fmt.Errorf("failed to encode the initial score of validation process %s: %w", processId, err)
		}
		now := time.Now()
		// A []byte parameter is formatted as bytea, so the JSON is bound as text.
		_, err = tx.Exec(`insert into version_score (package_id, version, revision, scored_at, status, reasons,
				validation_process_id, process_details)
			values (?, ?, ?, ?, '', '{}', ?, ?::jsonb)
			on conflict (package_id, version, revision) do update
			set scored_at             = excluded.scored_at,
				status                = excluded.status,
				reasons               = excluded.reasons,
				validation_process_id = excluded.validation_process_id,
				process_details       = excluded.process_details`,
			packageId, version, revision, now, processId, string(processDetails))
		if err != nil {
			return fmt.Errorf("failed to reset the score of validation process %s: %w", processId, err)
		}

		_, err = tx.Exec(`insert into linted_version (package_id, version, revision, lint_status, lint_details, linted_at, validation_process_id)
			values (?, ?, ?, ?, ?, ?, ?)
			on conflict (package_id, version, revision) do update
			set lint_status           = excluded.lint_status,
				lint_details          = excluded.lint_details,
				linted_at             = excluded.linted_at,
				validation_process_id = excluded.validation_process_id`,
			packageId, version, revision, view.VersionStatusInProgress, "", now, processId)
		if err != nil {
			return fmt.Errorf("failed to reset the linted version of validation process %s: %w", processId, err)
		}
		started = true
		return nil
	})
	if err != nil {
		var pgErr pg.Error
		if errors.As(err, &pgErr) && pgErr.Field('C') == "23505" && pgErr.Field('n') == "version_validation_process_processing_unique" {
			log.Debugf("Validation process of [ %s | %s@%d ] was not started: another one has just started", packageId, version, revision)
			return false, nil
		}
		return false, err
	}
	return started, nil
}

func (r *validationProcessRepositoryImpl) FindRetryCandidateProcessIds(ctx context.Context, maxAttempts int, retryDelay time.Duration, maxAge time.Duration, limit int) ([]string, error) {
	var ids []string
	_, err := r.cp.GetConnection().QueryContext(ctx, &ids, `select p.id
		from version_validation_process p
		where p.status = ? and p.error_kind = ?
			and p.retry_count < ?
			and p.finished_at is not null
			and p.finished_at > now() - make_interval(secs => ?)
			and p.finished_at <= now() - make_interval(secs => ? * power(2, p.retry_count))
			and not exists (select 1
				from version_validation_process n
				where n.package_id = p.package_id and n.version = p.version and n.revision = p.revision
					and (n.created_at, n.id) > (p.created_at, p.id))
			and not exists (select 1
				from version_validation_process a
				where a.package_id = p.package_id and a.version = p.version and a.revision = p.revision
					and a.status = ?)
		order by p.finished_at asc
		limit ?`,
		view.ValidationProcessError, view.ErrorKindRetriable,
		maxAttempts, maxAge.Seconds(), retryDelay.Seconds(),
		view.ValidationProcessProcessing,
		limit)
	if err != nil {
		return nil, fmt.Errorf("failed to find retry candidate validation processes: %w", err)
	}
	return ids, nil
}

func (r *validationProcessRepositoryImpl) StartProcessRetry(ctx context.Context, processId string, maxAttempts int, retryDelay time.Duration, optionalLinters []view.Linter) (bool, error) {
	if optionalLinters == nil {
		optionalLinters = []view.Linter{}
	}

	started := false
	err := r.cp.GetConnection().RunInTransaction(ctx, func(tx *pg.Tx) error {
		var process entity.VersionValidationProcess
		_, err := tx.QueryOne(&process, `select p.*
			from version_validation_process p
			where p.id = ? and p.status = ? and p.error_kind = ?
				and p.retry_count < ?
				and p.finished_at is not null
				and p.finished_at <= now() - make_interval(secs => ? * power(2, p.retry_count))
				and not exists (select 1
					from version_validation_process n
					where n.package_id = p.package_id and n.version = p.version and n.revision = p.revision
						and (n.created_at, n.id) > (p.created_at, p.id))
				and not exists (select 1
					from version_validation_process a
					where a.package_id = p.package_id and a.version = p.version and a.revision = p.revision
						and a.status = ?)
			for update of p`,
			processId, view.ValidationProcessError, view.ErrorKindRetriable,
			maxAttempts, retryDelay.Seconds(),
			view.ValidationProcessProcessing)
		if err != nil {
			if errors.Is(err, pg.ErrNoRows) {
				return nil
			}
			return fmt.Errorf("failed to lock validation process %s for retry: %w", processId, err)
		}

		var lintTask entity.VersionLintTask
		var scoringTask entity.VersionScoringTask
		var score entity.VersionScore
		var totalDocsCount, retriableRequiredDocsCount int
		var resetFreshLint, resetWaitingLint, resetQualityCheck bool
		canRetry := true

		if _, err = tx.QueryOne(&lintTask, `select * from version_lint_task where validation_process_id = ?`, process.Id); err != nil {
			if !errors.Is(err, pg.ErrNoRows) {
				return fmt.Errorf("failed to load version lint task for validation process %s: %w", process.Id, err)
			}
			canRetry = false
		}
		if canRetry {
			if _, err = tx.QueryOne(&scoringTask, `select * from version_scoring_task where validation_process_id = ?`, process.Id); err != nil {
				if !errors.Is(err, pg.ErrNoRows) {
					return fmt.Errorf("failed to load version scoring task for validation process %s: %w", process.Id, err)
				}
				canRetry = false
			}
		}
		if canRetry {
			if _, err = tx.QueryOne(pg.Scan(&totalDocsCount, &retriableRequiredDocsCount), `select count(*),
					count(*) filter (where status = ? and error_kind = ? and not (linter = any(?)))
				from document_lint_task
				where version_lint_task_id = ?`,
				view.TaskStatusError, view.ErrorKindRetriable, pg.Array(optionalLinters), lintTask.Id); err != nil {
				return fmt.Errorf("failed to count document lint tasks for validation process %s: %w", process.Id, err)
			}
			resetFreshLint = lintTask.ErrorKind == view.ErrorKindRetriable && lintTask.Status == view.TaskStatusError && totalDocsCount == 0
			resetWaitingLint = !resetFreshLint && lintTask.ErrorKind == view.ErrorKindRetriable &&
				(retriableRequiredDocsCount > 0 || (lintTask.Status == view.TaskStatusError && totalDocsCount > 0))
			resetQualityCheck = resetFreshLint || resetWaitingLint
			resetScoring := scoringTask.ErrorKind == view.ErrorKindRetriable || resetQualityCheck
			if !resetScoring {
				canRetry = false
			}
		}
		if canRetry {
			if _, err = tx.QueryOne(&score, `select * from version_score where package_id = ? and version = ? and revision = ? for update`,
				process.PackageId, process.Version, process.Revision); err != nil {
				if !errors.Is(err, pg.ErrNoRows) {
					return fmt.Errorf("failed to lock score row for validation process %s: %w", process.Id, err)
				}
				canRetry = false
			} else if score.ValidationProcessId != process.Id {
				canRetry = false
			}
		}

		if !canRetry {
			if _, err = tx.Exec(`update version_validation_process set error_kind = ? where id = ?`,
				view.ErrorKindNotRetriable, process.Id); err != nil {
				return fmt.Errorf("failed to mark validation process %s as not retriable: %w", process.Id, err)
			}
			return nil
		}

		res, err := tx.Exec(`update version_validation_process p
			set status = ?, retry_count = retry_count + 1, finished_at = null, error_kind = null
			where p.id = ?
				and not exists (select 1
					from version_validation_process n
					where n.package_id = p.package_id and n.version = p.version and n.revision = p.revision
						and (n.created_at, n.id) > (p.created_at, p.id))`,
			view.ValidationProcessProcessing, process.Id)
		if err != nil {
			return err
		}
		if res.RowsAffected() == 0 {
			return nil
		}

		if resetFreshLint {
			if _, err = tx.Exec(`update version_lint_task
				set status = ?, restart_count = 0, executor_id = '', details = '', error_kind = null, last_active = now()
				where id = ?`,
				view.TaskStatusNotStarted, lintTask.Id); err != nil {
				return fmt.Errorf("failed to reset version lint task %s: %w", lintTask.Id, err)
			}
		} else if resetWaitingLint {
			if _, err = tx.Exec(`update version_lint_task
				set status = ?, restart_count = 0, details = '', error_kind = null, last_active = now()
				where id = ?`,
				view.TaskStatusWaitingForDocs, lintTask.Id); err != nil {
				return fmt.Errorf("failed to reset waiting version lint task %s: %w", lintTask.Id, err)
			}
			if retriableRequiredDocsCount > 0 {
				if _, err = tx.Exec(`update document_lint_task
					set status = ?, restart_count = 0, executor_id = '', details = '', error_kind = null, last_active = null, lint_time_ms = 0
					where version_lint_task_id = ? and status = ? and error_kind = ? and not (linter = any(?))`,
					view.TaskStatusNotStarted, lintTask.Id, view.TaskStatusError, view.ErrorKindRetriable, pg.Array(optionalLinters)); err != nil {
					return fmt.Errorf("failed to reset document lint tasks of version lint task %s: %w", lintTask.Id, err)
				}
			}
		}
		if resetFreshLint || resetWaitingLint {
			if _, err = tx.Exec(`update linted_version
				set lint_status = ?, lint_details = '', linted_at = now()
				where package_id = ? and version = ? and revision = ? and validation_process_id = ?`,
				view.VersionStatusInProgress, process.PackageId, process.Version, process.Revision, process.Id); err != nil {
				return fmt.Errorf("failed to reset linted version for validation process %s: %w", process.Id, err)
			}
		}

		score.ProcessDetails.ProcessStatus = view.ScoringProcessProcessing
		score.Status = ""
		score.Reasons = []string{}
		if scoringTask.ErrorKind == view.ErrorKindRetriable {
			if score.ProcessDetails.PublicationIntegrity.ProcessStatus == view.ScoringProcessError {
				score.ProcessDetails.PublicationIntegrity = view.PublicationIntegrityCheck{ProcessStatus: view.ScoringProcessNotStarted}
			}
			if score.ProcessDetails.BackwardsCompatibility.ProcessStatus == view.ScoringProcessError {
				score.ProcessDetails.BackwardsCompatibility = view.BackwardsCompatibilityCheck{ProcessStatus: view.ScoringProcessNotStarted}
			}
			if score.ProcessDetails.QualityCheck.ProcessStatus == view.ScoringProcessError {
				resetQualityCheck = true
			}
			score.ProcessDetails.Debug = nil
		}
		if resetQualityCheck {
			score.ProcessDetails.QualityCheck = view.QualityCheck{ProcessStatus: view.ScoringProcessNotStarted}
		}
		score.ScoredAt = time.Now()
		if _, err = tx.Model(&score).WherePK().Update(); err != nil {
			return fmt.Errorf("failed to reset score row for validation process %s: %w", process.Id, err)
		}

		if _, err = tx.Exec(`update version_scoring_task
			set status = ?, restart_count = 0, executor_id = '', details = '', error_kind = null,
				last_attempt_errors = null, last_active = now(),
				handled_doc_task_ids = case when ? then null else handled_doc_task_ids end
			where id = ?`,
			view.TaskStatusNotStarted, resetQualityCheck, scoringTask.Id); err != nil {
			return fmt.Errorf("failed to reset scoring task %s: %w", scoringTask.Id, err)
		}

		started = true
		return nil
	})
	if err != nil {
		var pgErr pg.Error
		if errors.As(err, &pgErr) && pgErr.Field('C') == "23505" && pgErr.Field('n') == "version_validation_process_processing_unique" {
			log.Debugf("Retry of validation process %s was not started: another process of the revision is already processing", processId)
			return false, nil
		}
		return false, err
	}
	return started, nil
}
