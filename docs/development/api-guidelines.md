# API guidelines

Rules for designing, changing, deprecating, describing, and reviewing the REST APIs of the backend services:
[`portal-backend`](../../backend/portal-backend/), [`api-linter-service`](../../backend/api-linter-service/),
[`agents-backend`](../../backend/agents-backend/), and [`agent`](../../backend/agent/). The Go conventions for the
code itself stay in [the backend development guide](../../backend/portal-backend/docs/development_guide.md).

## Design

Backend API development is API-first: design and approve the API before you implement it. Each service keeps its
REST API as OpenAPI 3.0 documents in its `docs/api/` folder.

## Changes

Do not introduce breaking changes to the public API. There is one small exception: when the only consumer is the
frontend and both sides can ship the change at the same time.

When a change is breaking, add a new version of the endpoint. For example,
`/api/v2/packages/{packageId}/versions/{version}/references` becomes
`/api/v3/packages/{packageId}/versions/{version}/references`. Then mark the old endpoint as deprecated in the
specification and in the code (see [Deprecation](#deprecation)).

Additive, non-breaking changes need no synchronization with the frontend.

## Deprecation

Append the `_deprecated` postfix to deprecated methods and functions.

A new endpoint version is required when a change would break the API, for example when payload fields are updated.
Rename the existing controller, service, and view to `*_deprecated`, and add the new one under the proper name.

## Descriptions

A specification is the contract that a client relies on. Its parameters, request bodies, responses, and schemas
already state what the client sends and receives. A `description` adds only what they cannot express, such as what an
operation does and what a value means.

### Describe the contract, not the implementation

Describe what a client can observe, such as the states a resource goes through and when a value is final. Leave out
how the service produces the response: database tables and rows, background tasks and their retries, queues, and the
order of internal steps. A client cannot observe them, and a refactoring that keeps the contract makes such a
description wrong.

- Avoid: `Returns the score once its score row exists.`
- Write: `Returns the score of the package version, also while the score is being calculated.`

### Describe each API version on its own

The description of an operation, a schema, or a property covers only the API version it belongs to. A v1 operation
does not explain how v2 behaves, and a v2 operation does not mention v1. A client that starts with the new version
reads its description without knowing the old one.

Put each statement in the description of the operation, schema, or property it is about. A tag, or a schema that
several versions share, holds only what is true for all of them. A description may name another operation that the
client calls next, such as the operation that returns the result, but does not describe how that operation behaves.

### Mark a deprecated operation in its description

Besides `deprecated: true`, start the description of a deprecated operation with `DEPRECATED:`, so that the description
alone shows that the operation is deprecated.

### Put upgrade notes in the deprecated operation

Notes on moving to the new version go at the end of the description of the deprecated operation, under an
`Upgrade details` heading. The rest of that description covers only the deprecated operation itself. The new version
does not mention the old one, so the upgrade notes are the only place that mentions both versions.

```yaml
      deprecated: true
      description: |
        DEPRECATED: Returns the score of the package version when the score is final.

        #### Upgrade details

        `GET /api/v2/packages/{packageId}/versions/{version}/scoring` replaces this operation. It also returns the
        score while the score is being calculated, with the state of the calculation in `processDetails`.
```

### Keep error codes out of the contract

The specification does not document error codes: a description does not list or explain them, and the specification
does not promise that an error response carries a particular code. A code can change without a new API version, so a
client that relies on it can break. A response example may still show a code, because the example shows a real
response body. Describe the error case in words.

- Avoid: `The package version has no score row (error code 2400).`
- Write: `The package version has no score: it has never been validated, or its first validation has not started.`

### Describe only the cases a client can meet

Every state, value, and error that a description mentions is one a client can receive. Leave out combinations the
service does not produce, and internal failures that the client cannot tell apart. Use the terms of the specification:
a term that appears nowhere in it tells the client nothing. When a description has to explain a result that
contradicts itself, check the behavior first: such a result is usually a defect of the service, not a case to
document.

## Review

Treat the API as code and review it the same way.

1. Make API changes in a separate branch.
2. Publish the API to APIHUB for review and link it in the descriptions of the business analysis, backend, and
   frontend issues.
3. Open a pull request whose title follows
   [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/#summary) and links the issue.
   Add the `API` label and ask the business analysis, backend, and frontend teams for review.
4. Confirm with the backend and frontend teams that the API was reviewed and every comment is resolved. Then add the
   `api_approved` label to the issue.
5. Merge the API branch into the backend branch of the issue before the backend branch goes to `develop`.

For branches, pull requests, and commit messages in general, see [the contributor workflow](./workflow.md).
