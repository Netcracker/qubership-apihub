package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/db"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/entity"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/view"
	"github.com/go-pg/pg/v10"
)

const MaxScoringTaskRestarts = 2

type ScoringTaskRepository interface {
	ClaimFreeScoringTask(ctx context.Context, executorId string) (task *entity.VersionScoringTask, exhausted bool, err error)
	GetProcessingTasks(ctx context.Context, executorId string) ([]entity.VersionScoringTask, error)
	GetProcessingTask(ctx context.Context, taskId string, executorId string) (*entity.VersionScoringTask, error)
	RefreshLeases(ctx context.Context, executorId string) error
	RecordAttemptFailure(ctx context.Context, taskId string, executorId string, details string, errorKind view.ErrorKind, lastErrors *entity.ScoringAttemptErrors) (owned bool, err error)
	CloseLostTask(ctx context.Context, taskId string, executorId string, details string) error

	UpdatePublicationIntegrity(ctx context.Context, task entity.VersionScoringTask, check view.PublicationIntegrityCheck) (bool, error)
	UpdateBackwardsCompatibility(ctx context.Context, task entity.VersionScoringTask, check view.BackwardsCompatibilityCheck) (bool, error)
	UpdateQualityCheck(ctx context.Context, task entity.VersionScoringTask, handledDocTaskIds []string, check view.QualityCheck) (bool, error)
	CompleteScoring(ctx context.Context, task entity.VersionScoringTask, score entity.VersionScore, details string, errorKind view.ErrorKind) (bool, error)
	ScoringFailed(ctx context.Context, task entity.VersionScoringTask, score entity.VersionScore, details string, errorKind view.ErrorKind) (bool, error)
}

func NewScoringTaskRepository(cp db.ConnectionProvider) ScoringTaskRepository {
	return &scoringTaskRepositoryImpl{cp: cp}
}

type scoringTaskRepositoryImpl struct {
	cp db.ConnectionProvider
}

func (r *scoringTaskRepositoryImpl) ClaimFreeScoringTask(ctx context.Context, executorId string) (*entity.VersionScoringTask, bool, error) {
	var result *entity.VersionScoringTask
	err := r.cp.GetConnection().RunInTransaction(ctx, func(tx *pg.Tx) error {
		var ents []entity.VersionScoringTask
		_, err := tx.Query(&ents, `select t.*
			from version_scoring_task t
			join version_validation_process r on r.id = t.validation_process_id
			where (t.status = ? or (t.status = ? and t.last_active < now() - ? * interval '1 second'))
				and r.status = ?
			order by t.created_at asc limit 1 for no key update of t skip locked`,
			view.TaskStatusNotStarted, view.TaskStatusProcessing, buildKeepaliveTimeoutSec, view.ValidationProcessProcessing)
		if err != nil {
			return fmt.Errorf("failed to claim free scoring task: %w", err)
		}
		if len(ents) == 0 {
			return nil
		}
		// A claim of a task that is still processing takes over an expired lease, which counts as an attempt. The status
		// on the right-hand side is the old value.
		var claimed entity.VersionScoringTask
		if _, err := tx.QueryOne(&claimed, `update version_scoring_task
			set status = ?, executor_id = ?, last_active = now(),
				restart_count = restart_count + case when status = ? then 1 else 0 end,
				last_attempt_errors = case when status = ? then null else last_attempt_errors end
			where id = ? returning *`,
			view.TaskStatusProcessing, executorId,
			view.TaskStatusProcessing,
			view.TaskStatusProcessing,
			ents[0].Id); err != nil {
			return fmt.Errorf("failed to claim scoring task %s: %w", ents[0].Id, err)
		}
		result = &claimed
		return nil
	})
	if err != nil || result == nil {
		return nil, false, err
	}
	return result, result.RestartCount >= MaxScoringTaskRestarts, nil
}

func (r *scoringTaskRepositoryImpl) GetProcessingTasks(ctx context.Context, executorId string) ([]entity.VersionScoringTask, error) {
	var result []entity.VersionScoringTask
	err := r.cp.GetConnection().ModelContext(ctx, &result).
		Where("executor_id = ?", executorId).
		Where("status = ?", view.TaskStatusProcessing).
		Order("created_at ASC").
		Select()
	if err != nil {
		return nil, err
	}
	return result, nil
}

func (r *scoringTaskRepositoryImpl) GetProcessingTask(ctx context.Context, taskId string, executorId string) (*entity.VersionScoringTask, error) {
	var result entity.VersionScoringTask
	err := r.cp.GetConnection().ModelContext(ctx, &result).
		Where("id = ?", taskId).
		Where("executor_id = ?", executorId).
		Where("status = ?", view.TaskStatusProcessing).
		Select()
	if err != nil {
		if errors.Is(err, pg.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	return &result, nil
}

func (r *scoringTaskRepositoryImpl) RefreshLeases(ctx context.Context, executorId string) error {
	_, err := r.cp.GetConnection().ExecContext(ctx,
		"update version_scoring_task set last_active = now() where executor_id = ? and status = ?",
		executorId, view.TaskStatusProcessing)
	return err
}

func (r *scoringTaskRepositoryImpl) RecordAttemptFailure(ctx context.Context, taskId string, executorId string, details string, errorKind view.ErrorKind, lastErrors *entity.ScoringAttemptErrors) (bool, error) {
	res, err := r.cp.GetConnection().ExecContext(ctx,
		"update version_scoring_task set restart_count = restart_count + 1, details = ?, error_kind = nullif(?, ''), last_attempt_errors = ? where id = ? and executor_id = ? and status = ?",
		details, errorKind, lastErrors, taskId, executorId, view.TaskStatusProcessing)
	if err != nil {
		return false, err
	}
	return res.RowsAffected() > 0, nil
}

func (r *scoringTaskRepositoryImpl) CloseLostTask(ctx context.Context, taskId string, executorId string, details string) error {
	_, err := r.cp.GetConnection().ExecContext(ctx,
		"update version_scoring_task set status = ?, details = ?, error_kind = ?, last_active = now() where id = ? and executor_id = ? and status = ?",
		view.TaskStatusError, details, view.ErrorKindNotRetriable, taskId, executorId, view.TaskStatusProcessing)
	return err
}

// Score writes check restart_count so an attempt whose lease was reclaimed cannot overwrite the new claim.
func (r *scoringTaskRepositoryImpl) UpdatePublicationIntegrity(ctx context.Context, task entity.VersionScoringTask, check view.PublicationIntegrityCheck) (bool, error) {
	written := false
	err := r.cp.GetConnection().RunInTransaction(ctx, func(tx *pg.Tx) error {
		res, err := tx.Exec(`update version_scoring_task
			set last_active = now()
			where id = ? and executor_id = ? and status = ? and restart_count = ?`,
			task.Id, task.ExecutorId, view.TaskStatusProcessing, task.RestartCount)
		if err != nil {
			return fmt.Errorf("failed to fence scoring task %s: %w", task.Id, err)
		}
		if res.RowsAffected() == 0 {
			return nil
		}
		res, err = tx.Exec(`update version_score
			set process_details = jsonb_set(process_details, '{publicationIntegrity}', ?), scored_at = ?
			where package_id = ? and version = ? and revision = ? and validation_process_id = ?`,
			check, time.Now(), task.PackageId, task.Version, task.Revision, task.ValidationProcessId)
		if err != nil {
			return fmt.Errorf("failed to update score row: %w", err)
		}
		if res.RowsAffected() == 0 {
			return nil
		}
		written = true
		return nil
	})
	if err != nil {
		return false, err
	}
	return written, nil
}

func (r *scoringTaskRepositoryImpl) UpdateBackwardsCompatibility(ctx context.Context, task entity.VersionScoringTask, check view.BackwardsCompatibilityCheck) (bool, error) {
	written := false
	err := r.cp.GetConnection().RunInTransaction(ctx, func(tx *pg.Tx) error {
		res, err := tx.Exec(`update version_scoring_task
			set last_active = now()
			where id = ? and executor_id = ? and status = ? and restart_count = ?`,
			task.Id, task.ExecutorId, view.TaskStatusProcessing, task.RestartCount)
		if err != nil {
			return fmt.Errorf("failed to fence scoring task %s: %w", task.Id, err)
		}
		if res.RowsAffected() == 0 {
			return nil
		}
		res, err = tx.Exec(`update version_score
			set process_details = jsonb_set(process_details, '{backwardsCompatibility}', ?), scored_at = ?
			where package_id = ? and version = ? and revision = ? and validation_process_id = ?`,
			check, time.Now(), task.PackageId, task.Version, task.Revision, task.ValidationProcessId)
		if err != nil {
			return fmt.Errorf("failed to update score row: %w", err)
		}
		if res.RowsAffected() == 0 {
			return nil
		}
		written = true
		return nil
	})
	if err != nil {
		return false, err
	}
	return written, nil
}

func (r *scoringTaskRepositoryImpl) UpdateQualityCheck(ctx context.Context, task entity.VersionScoringTask, handledDocTaskIds []string, check view.QualityCheck) (bool, error) {
	written := false
	err := r.cp.GetConnection().RunInTransaction(ctx, func(tx *pg.Tx) error {
		res, err := tx.Exec(`update version_scoring_task
			set last_active = now()
			where id = ? and executor_id = ? and status = ? and restart_count = ?`,
			task.Id, task.ExecutorId, view.TaskStatusProcessing, task.RestartCount)
		if err != nil {
			return fmt.Errorf("failed to fence scoring task %s: %w", task.Id, err)
		}
		if res.RowsAffected() == 0 {
			return nil
		}
		res, err = tx.Exec(`update version_score
			set process_details = jsonb_set(process_details, '{qualityCheck}', ?), scored_at = ?
			where package_id = ? and version = ? and revision = ? and validation_process_id = ?`,
			check, time.Now(), task.PackageId, task.Version, task.Revision, task.ValidationProcessId)
		if err != nil {
			return fmt.Errorf("failed to update score row: %w", err)
		}
		if res.RowsAffected() == 0 {
			return nil
		}
		if _, err = tx.Exec("update version_scoring_task set handled_doc_task_ids = ? where id = ?",
			pg.Array(handledDocTaskIds), task.Id); err != nil {
			return fmt.Errorf("failed to store the handled document tasks of scoring task %s: %w", task.Id, err)
		}
		written = true
		return nil
	})
	if err != nil {
		return false, err
	}
	return written, nil
}

func (r *scoringTaskRepositoryImpl) CompleteScoring(ctx context.Context, task entity.VersionScoringTask, score entity.VersionScore, details string, errorKind view.ErrorKind) (bool, error) {
	written := false
	err := r.cp.GetConnection().RunInTransaction(ctx, func(tx *pg.Tx) error {
		res, err := tx.Exec(`update version_scoring_task
			set last_active = now()
			where id = ? and executor_id = ? and status = ? and restart_count = ?`,
			task.Id, task.ExecutorId, view.TaskStatusProcessing, task.RestartCount)
		if err != nil {
			return fmt.Errorf("failed to fence scoring task %s: %w", task.Id, err)
		}
		if res.RowsAffected() == 0 {
			return nil
		}
		res, err = tx.Exec(`update version_score
			set status = ?, reasons = ?, process_details = ?, scored_at = ?
			where package_id = ? and version = ? and revision = ? and validation_process_id = ?`,
			score.Status, pg.Array(score.Reasons), score.ProcessDetails, time.Now(),
			task.PackageId, task.Version, task.Revision, task.ValidationProcessId)
		if err != nil {
			return fmt.Errorf("failed to update score row: %w", err)
		}
		if res.RowsAffected() == 0 {
			return nil
		}
		if _, err = tx.Exec("update version_scoring_task set status = ?, details = ?, error_kind = nullif(?, ''), last_active = now() where id = ?",
			view.TaskStatus(score.ProcessDetails.ProcessStatus), details, errorKind, task.Id); err != nil {
			return fmt.Errorf("failed to complete scoring task %s: %w", task.Id, err)
		}
		written = true
		return nil
	})
	if err != nil {
		return false, err
	}
	return written, nil
}

func (r *scoringTaskRepositoryImpl) ScoringFailed(ctx context.Context, task entity.VersionScoringTask, score entity.VersionScore, details string, errorKind view.ErrorKind) (bool, error) {
	written := false
	err := r.cp.GetConnection().RunInTransaction(ctx, func(tx *pg.Tx) error {
		res, err := tx.Exec(`update version_scoring_task
			set last_active = now()
			where id = ? and executor_id = ? and status = ? and restart_count = ?`,
			task.Id, task.ExecutorId, view.TaskStatusProcessing, task.RestartCount)
		if err != nil {
			return fmt.Errorf("failed to fence scoring task %s: %w", task.Id, err)
		}
		if res.RowsAffected() == 0 {
			return nil
		}
		res, err = tx.Exec(`update version_score
			set status = ?, reasons = ?, process_details = ?, scored_at = ?
			where package_id = ? and version = ? and revision = ? and validation_process_id = ?`,
			score.Status, pg.Array(score.Reasons), score.ProcessDetails, time.Now(),
			task.PackageId, task.Version, task.Revision, task.ValidationProcessId)
		if err != nil {
			return fmt.Errorf("failed to update score row: %w", err)
		}
		if res.RowsAffected() == 0 {
			return nil
		}
		if _, err = tx.Exec("update version_scoring_task set status = ?, details = ?, error_kind = ?, last_active = now() where id = ?",
			view.TaskStatusError, details, errorKind, task.Id); err != nil {
			return fmt.Errorf("failed to fail scoring task %s: %w", task.Id, err)
		}
		written = true
		return nil
	})
	if err != nil {
		return false, err
	}
	return written, nil
}
