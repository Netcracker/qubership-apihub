# OpenAI default models for the AI Autonomous agent

## Status

Accepted

<!-- markdownlint-disable MD001 -->

#### Date

2026-12-07

#### Owner

@alagishev

#### Participants and approvers

APIHUB maintainers (@alagishev)

#### Related ADRs

None. The initial model selection was recorded in the
[autonomous agent design](../autonomous-agent/design.md#models); this ADR updates that choice.

<!-- markdownlint-enable MD001 -->

## Context

The AI Autonomous agent runs every model call through `opencode run` against the OpenAI API, using five model
variables whose defaults live in `tools/agent/lib/config.js`: `AGENT_MODEL_IMPLEMENT`, `AGENT_MODEL_REVIEW`,
`AGENT_MODEL_VERIFY`, `AGENT_MODEL_LIGHT`, and `AGENT_MODEL_TRIAGE`. The repository sets no `AGENT_MODEL_*` variables
in GitHub, so the defaults in `config.js` control every production run.

`loadConfig` rejects any configuration where `AGENT_MODEL_IMPLEMENT` and `AGENT_MODEL_REVIEW` name the same model ID,
regardless of reasoning effort. The design keeps a stronger model for code generation and a different, cheaper model
for review.

The original defaults were chosen on October 23, 2026:

- `implementer` (`AGENT_MODEL_IMPLEMENT`): `openai/gpt-6.1-sol:high`
- `pr-reviewer` and `self-reviewer` (`AGENT_MODEL_REVIEW`): `openai/gpt-6-luna:max`
- `verifier` (`AGENT_MODEL_VERIFY`): `openai/gpt-6.1-sol:medium`
- `analyst` and `assistant` (`AGENT_MODEL_LIGHT`): `openai/gpt-6-luna:medium`
- `ci-triager` (`AGENT_MODEL_TRIAGE`): `openai/gpt-6.1-sol:medium`

Since then, OpenAI released newer GPT-6 models and added a mid-tier option between Luna and Sol. Standard short-context
API prices per million tokens on December 7, 2026 (from OpenAI and `models.dev`, all with a 1.05 million token context
window and 128000 token output limit):

| Model | Release date | Input (USD) | Cached input (USD) | Output (USD) | Reasoning efforts |
|---|---|---:|---:|---:|---|
| `gpt-6.2-astra` | 2026-11-17 | 8.00 | 0.40 | 40.00 | `low`, `medium`, `high`, `xhigh`, `max` |
| `gpt-6.2-sol` | 2026-11-17 | 2.00 | 0.10 | 10.00 | `low`, `medium`, `high`, `xhigh`, `max` |
| `gpt-6.1-terra` | 2026-10-26 | 1.00 | 0.05 | 5.00 | `none`, `low`, `medium`, `high`, `xhigh`, `max` |
| `gpt-6.1-sol` | 2026-09-29 | 2.00 | 0.10 | 10.00 | `low`, `medium`, `high`, `xhigh`, `max` |
| `gpt-6-luna` | 2026-09-22 | 0.10 | 0.01 | 0.50 | `none`, `low`, `medium`, `high`, `xhigh`, `max` |

Three changes matter for the agent:

- `gpt-6.2-sol` replaces `gpt-6.1-sol` at the same token rates ($2.00 input, $0.10 cached, $10.00 output). It adds
  stronger coding, terminal, and security-sensitive code generation while pruning unnecessary reasoning steps.
- `gpt-6.1-terra` introduces a tier at half the price of Sol ($1.00 input, $0.05 cached, $5.00 output) with strong
  code, terminal, and visual reasoning, well above `gpt-6-luna`.
- `gpt-6-luna` has no newer release and kept its $0.10 / $0.01 / $0.50 launch pricing past November 21, 2026.

The workflow also pinned `OPENCODE_VERSION` to `1.19.4` (released October 22, 2026, before `gpt-6.1-terra` and
`gpt-6.2-sol`). The latest 1.x patch is `1.19.6` (released November 17, 2026).

## Decision

We will update the default OpenAI models in `tools/agent/lib/config.js` to a cost-optimized GPT-6.2/6.1/6 set and
update `OPENCODE_VERSION` in `.github/workflows/ai-autonomous-agent.yml` from `1.19.4` to `1.19.6`:

| Variable | Roles | New default | Previous default |
|---|---|---|---|
| `AGENT_MODEL_IMPLEMENT` | `implementer` | `openai/gpt-6.2-sol:high` | `openai/gpt-6.1-sol:high` |
| `AGENT_MODEL_REVIEW` | `pr-reviewer`, `self-reviewer` | `openai/gpt-6-luna:max` | `openai/gpt-6-luna:max` |
| `AGENT_MODEL_VERIFY` | `verifier` | `openai/gpt-6.1-terra:medium` | `openai/gpt-6.1-sol:medium` |
| `AGENT_MODEL_LIGHT` | `analyst`, `assistant` | `openai/gpt-6-luna:medium` | `openai/gpt-6-luna:medium` |
| `AGENT_MODEL_TRIAGE` | `ci-triager` | `openai/gpt-6.1-terra:medium` | `openai/gpt-6.1-sol:medium` |

### Justification

- **Better coding at the same price for `implementer`.** `gpt-6.2-sol:high` costs the same per token as
  `gpt-6.1-sol:high`, runs faster, and prunes redundant reasoning. Implementation quality is where a miss costs the
  most (a full CI cycle and another attempt), so keeping the Sol tier here pays off.
- **Half the token cost for `verifier` and `ci-triager`.** Both roles perform bounded judgment tasks: checking whether
  a review finding holds in the code, or classifying a CI failure from logs and a diff. `gpt-6.1-terra:medium` cuts
  their token price by 50 percent while staying far stronger than `gpt-6-luna` and distinct from `gpt-6-luna` on
  verification. On the design's illustrative pull request review (300000 input and 30000 output tokens for review,
  100000 input and 10000 output tokens for verification, uncached), the estimated cost drops from about $0.35 to
  about $0.20.
- **Keep `gpt-6-luna` for high-volume review and light tasks.** `gpt-6-luna` remains the newest Luna model and the
  cheapest GPT-6 tier by an order of magnitude. Pairing `gpt-6-luna:max` (`pr-reviewer`) with `gpt-6.1-terra:medium`
  (`verifier`) preserves cross-model verification at a lower total cost.
- **Align `OPENCODE_VERSION` to `1.19.6`.** Although opencode fetches `models.dev` at runtime, `1.19.6` is the
  latest 1.x release published alongside `gpt-6.2-sol` and keeps the bundled model catalog and price table aligned
  without crossing to opencode 2.x.
- **Rejected: upgrade `pr-reviewer` and `self-reviewer` to `gpt-6.1-terra:high`.** That would improve review depth,
  but it raises the illustrative pull request review cost from about $0.35 to about $0.75 (more than double) because
  review reads the whole diff and skills. Maintainers can still test it without a commit by setting
  `AGENT_MODEL_REVIEW`.
- **Rejected: replace `gpt-6.1-sol` with `gpt-6.2-sol` everywhere and leave `verifier` and `ci-triager` on Sol.**
  That misses a 50 percent cost reduction on two roles that do not need Sol-level code generation.
- **Rejected: use `gpt-6.2-astra` for `implementer`.** Even after its 20 percent price cut (from $10/$50 to
  $8/$40), Astra remains four times as expensive as `gpt-6.2-sol` for a small coding gain on FrontierCode.

## Consequences

- Every automatic pull request review and `/agent ci_check` run becomes cheaper per token, and every implementation
  run uses `gpt-6.2-sol:high`.
- `verifier` and `ci-triager` move from Sol to Terra. If weekly reports or pull request reviews show higher false
  positives in verification or weaker CI triage, set `AGENT_MODEL_VERIFY` or `AGENT_MODEL_TRIAGE` to
  `openai/gpt-6.2-sol:medium` in the repository variables as an immediate rollback without a code change.
- Requests above 272000 input tokens still trigger OpenAI's long-context surcharge across all three models; the
  existing diff size limits (`AGENT_REVIEW_MAX_LINES`, `AGENT_REVIEW_MAX_FILES`) remain the control against that.
- Updating `OPENCODE_VERSION` stays on the `1.x` line; moving to opencode `2.x` still requires verifying the CLI
  flags and JSON event schema separately.
- The model defaults in `docs/internal/autonomous-agent/architecture.md`,
  `docs/internal/autonomous-agent/technical-details.md`, and `docs/development/autonomous-agent.md` are updated in the
  same pull request.
