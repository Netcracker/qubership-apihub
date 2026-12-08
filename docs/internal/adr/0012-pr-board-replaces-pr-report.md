# The PR board replaces the CI repository's PR report

## Status

Proposed

<!-- markdownlint-disable MD001 -->

#### Date

#### Owner

@alagishev

#### Participants and approvers

APIHUB maintainers

#### Related ADRs

- [0009](./0009-pages-published-from-develop.md): Pages publishes the site from `develop`.
- [0011](./0011-pr-board-test-stack.md): the PR board test stack.

<!-- markdownlint-enable MD001 -->

## Context

The old [PR report](https://netcracker.github.io/qubership-apihub-ci/report_prs_latest.html) was a daily Python job
in `qubership-apihub-ci`. It used an organization personal access token (PAT) and published a static snapshot to
that repository's `gh-pages` branch. It found repositories by the `apihub` topic and fetched at most 30 PRs per
repository.

## Decision

We will replace the report with the board in [sites/pr-board](../../../sites/pr-board/README.md).
The [Pages workflow](../../../.github/workflows/pages.yml) publishes the board from `develop`.
Each viewer's browser loads live GitHub data with a personal token and refreshes it automatically.
Repositories come from the fixed list in [src/defaults.ts](../../../sites/pr-board/src/defaults.ts).
The board is an internal tool for the development team, not a product feature.

### Justification

- Keeping the daily report would retain the stored organization PAT and delay updates until the next snapshot.
- A scheduled snapshot in this repository cannot use the default `GITHUB_TOKEN` to read other repositories' PR
  data or the organization's GitHub Projects. Storing an organization PAT here would retain the credential we
  are dropping.
- Browser requests with a personal token provide live data without a shared credential in CI.

## Consequences

- Each viewer needs a personal token.
- Maintainers must add each new `apihub` repository to the fixed list by hand.
- The old workflow, Python script, and published `gh-pages` files stay in `qubership-apihub-ci` until a change
  in that repository retires them. Nothing in this repository links to the old report.
