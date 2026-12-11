---
description: Dependency cleanup, pruning, and deduplication checks for the monorepo.
applyTo: "**/package.json,**/pom.xml,**/go.mod,pnpm-lock.yaml"
---

When you audit, remove, move, or deduplicate dependencies in `package.json`, `pom.xml`, or `go.mod` across the
repository, apply the `apihub-dependency-cleanup` skill before you finish.
