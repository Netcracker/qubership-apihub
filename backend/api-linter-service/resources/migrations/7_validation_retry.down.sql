drop index if exists document_lint_task_version_lint_task_id_index;
drop index if exists version_validation_process_package_id_version_revision_index;

alter table version_scoring_task
    drop column if exists error_kind;

alter table document_lint_task
    drop column if exists error_kind;

alter table version_lint_task
    drop column if exists error_kind;

alter table version_validation_process
    drop column if exists error_kind,
    drop column if exists retry_count,
    drop column if exists finished_at;
