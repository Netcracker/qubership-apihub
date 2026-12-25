---
name: apihub-openapi-authoring
description: Write or review the descriptions in an OpenAPI specification of a qubership-apihub backend service (backend/*/docs/api/*.yaml). Use when adding or changing the description of an operation, a schema, a property, a response, or a tag, when a REST change updates a specification, or when reviewing a pull request that changes one.
---

# OpenAPI descriptions (qubership-apihub)

The rules live in one place: the `Descriptions` section of `docs/development/api-guidelines.md`. This skill does not
repeat them.

1. Before you write or change a description in `backend/*/docs/api/*.yaml`, read that section in full.
2. Apply every rule of the section to each description you write or change.
3. When you review a change, check each changed description against the section, and report every description that
   breaks a rule. Name the rule in the finding.

The other sections of the same page, on versioning and deprecation, apply to the specifications too.
