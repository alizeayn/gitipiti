# ADR-0005 — LLM Configuration and Durable Background Processing

- **Status:** Proposed
- **Date:** 2026-11-30
- **Deciders:** Project owner
- **Related:** [`spec.md`](../../../spec.md) §5.13–5.14, §9, §11; [`background-processing.md`](../background-processing.md); [`llm-configuration.md`](../llm-configuration.md)

## Context

The owner wants:

- OpenCode Go as the provider.
- **MiMo V2.6 Flash** (`mimo-v2.6-flash`) for summaries and the Pi Agent.
- Agent thinking level **medium**.
- The ability to change the API key and per-purpose models from Settings,
  including on mobile.
- A separate model for discovery/summarization versus other features.
- Reliable asynchronous discovery/summarization that knows what is new,
  processed, pending, or failed.
- No loss of progress when the key is invalid, credits run out, or the provider
  is down; resume after a fix without repeating completed work.
- A responsive UI while processing runs in the background.

## Decision

**LLM configuration:**

- Default provider `opencode-go`; default model `mimo-v2.6-flash` for
  `discovery_summary`, `project_profile`, `agent_chat`, `translation`, and
  `utility`.
- Agent thinking level default `medium`; summary/translation `low`; utility
  `off`/`low`.
- Per-purpose model/thinking rows in `llm_model_configs`; owner-editable.
- Encrypted credential store with validation, versioning, and provider health.
- Model/thinking are part of the cache key; changing them does not rewrite old
  summaries automatically.
- Env vars are bootstrap/fallback only.

**Background processing:**

- `pg-boss` for execution (leases, retries, scheduling, priority, dead-letter).
- Durable domain state in `discovery_runs`, `discovery_events`,
  `repository_processing`, `processing_tasks`, `processing_task_events`.
- Deterministic deduplication key:
  `(repository, revision, task_type, locale, purpose, prompt_version, model,
  thinking_level, input_hash)`.
- Separate discovery from enrichment/summarization; the daily list renders
  immediately and fills in progressively.
- New vs known by GitHub ID + revision/input hashes; stars-only changes do not
  call the LLM.
- Bounded concurrency (global, provider, task type, project), backpressure, and
  agent priority.
- Error taxonomy: auth, quota, rate limit, transient, invalid output, content
  unsupported, canceled.
- Shared provider circuit breaker; auth/quota/outage pauses tasks and preserves
  them; valid key resumes pending work.
- Reconcile queue/domain state on startup; at-least-once-safe idempotent effects.
- Admin visibility and retry/cancel controls.

## Rationale

- A single cheap model satisfies the current cost/quality requirement and
  simplifies routing; per-purpose overrides preserve future flexibility.
- Medium thinking for the agent balances reasoning and token use.
- pg-boss avoids Redis on a constrained shared server.
- Queue-only state cannot answer "what is pending/failed?" after a crash; a
  durable domain layer can.
- Content-addressed tasks prevent repeated LLM work and make resume safe.
- A shared circuit breaker prevents retry storms and quota burn during outages.

## Consequences

Positive:

- Owner can recover from key/quota issues without engineering intervention.
- UI stays responsive; summaries appear progressively.
- Completed work is never repeated unnecessarily.
- Model choices are explicit, auditable, and cache-safe.

Negative:

- Two layers (queue + domain state) require reconciliation logic.
- More tables/state transitions than a naive queue.
- Per-purpose model changes can produce mixed-model content; the UI must label
  freshness/model.
- Medium thinking costs more than off/low for agent runs (accepted).

## Alternatives considered

| Alternative | Why not chosen |
|---|---|
| Single fixed model in `.env` | Violates Settings/mobile requirement. |
| Stronger model for summaries | Higher cost; MiMo Flash is sufficient for current needs; can override later. |
| Queue state as the only source of truth | Lost after restart/cleanup; cannot show accurate progress. |
| Synchronous summary generation in the request | Blocks UI; fails on provider outage; no resume. |
| In-memory progress map | Not durable; wrong after restart. |
| Redis/BullMQ | Extra service on a tight host; no measured need. |
| Automatic regeneration on model change | Expensive and surprising; explicit action is better. |

## Follow-ups

- Stage 1: state tables, worker skeleton, provider health, settings skeleton.
- Stage 2: discovery + progressive UI + resume tests.
- Stage 3: per-purpose model UI, credential encryption, validation, budget.
- Measure MiMo Flash summary quality/cost; revisit only with evidence.
