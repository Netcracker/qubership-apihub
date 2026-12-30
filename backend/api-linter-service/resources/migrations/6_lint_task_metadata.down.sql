alter table linted_document
    drop column if exists version_lint_task_id;

alter table version_score
    drop column if exists version_lint_task_id;

alter table linted_version
    drop column if exists version_lint_task_id;

alter table version_lint_task
    drop column if exists metadata;
