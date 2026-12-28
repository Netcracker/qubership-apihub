alter table version_lint_task
    add column metadata jsonb;

alter table linted_version
    add column version_lint_task_id varchar;

alter table version_score
    add column version_lint_task_id varchar;

alter table linted_document
    add column version_lint_task_id varchar;
