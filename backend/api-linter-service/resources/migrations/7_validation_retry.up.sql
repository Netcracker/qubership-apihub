-- TODO: Processes and tasks that failed before this migration keep error_kind NULL, and those processes keep
-- finished_at NULL, so the automatic retry never selects them. Decide whether to retry them, which needs both
-- columns filled, or to retry only failures after the upgrade and set their error_kind to 'not_retriable'.
alter table version_validation_process
    add column finished_at timestamp without time zone,
    add column retry_count integer default 0 not null,
    add column error_kind  varchar;

alter table version_lint_task
    add column error_kind varchar;

alter table document_lint_task
    add column error_kind varchar;

alter table version_scoring_task
    add column error_kind varchar;

create index version_validation_process_package_id_version_revision_index
on version_validation_process (package_id, version, revision); -- noqa: RF04

create index document_lint_task_version_lint_task_id_index
on document_lint_task (version_lint_task_id);
