# Background Processing and Durable State

| Field | Value |
|---|---|
| Status | Proposed design for review |
| Stage | Stage 0 |
| Related | [`spec.md`](../../spec.md) §9, §11, §18; [schema draft](../database/schema-draft.md); ADR-0005 |

This document defines how discovery, enrichment, workspace preparation,
summarization, and translation run reliably in the background without blocking
the UI or losing progress when the LLM provider fails.

---

## 1. Requirements

1. Know which repositories have been discovered, which are new, which are known,
   and which are processed.
2. Avoid repeated work when metadata/timestamps/content have not changed.
3. Queue new or stale repositories for processing.
4. Process asynchronously with bounded parallelism.
5. Make results available progressively.
6. Persist task state across restarts, invalid keys, exhausted credits, and
   provider outages.
7. Resume from the exact completed/pending/failed boundary after a fix.
8. Keep the UI responsive at all times.
9. Make state observable and auditable.
10. Never corrupt existing data or duplicate summaries.

---

## 2. Two-layer model

### 2.1 Execution layer: pg-boss

pg-boss provides:

- at-least-once delivery with leases;
- retries with backoff;
- scheduling/cron;
- priorities;
- dead-letter queues;
- singleton/deduplication keys;
- transactional enqueue with application writes.

Queues (names indicative):

| Queue | Purpose | Priority |
|---|---|---|
| `discovery.run` | Fetch Trending/Explore/Search, record candidates. | P2 |
| `manual.discovery` | Owner-submitted repository URL through the same pipeline. | P1 |
| `repo.enrich` | Metadata, README, tree, languages, releases. | P2 |
| `repo.workspace` | Clone/export/code map. | P1 |
| `repo.issues` / `repo.pulls` | Delta sync of issues/PRs. | P3 |
| `summary.section` | Generate one summary section. | P2 |
| `summary.translate` | Generate one locale section. | P3 |
| `ranking.recompute` | Personalized/contribution scores. | P3 |
| `agent.run` | One project chat turn. | P0 |
| `cleanup.run` | Eviction, retention, aggregation. | P4 |

### 2.2 Implemented Stage 4 worker

The demo currently uses `processing_tasks` instead of pg-boss. It has priority,
payload JSONB, nullable project IDs for discovery/manual tasks, `SKIP LOCKED`
claiming, and 5/15-minute leases. Discovery and manual tasks preempt summaries;
summary tasks are ordered by recommendation score. Discovery uses bounded
metadata concurrency and a summary budget; see
[discovery and recommendations](discovery-and-recommendations.md).

### 2.3 Domain state layer

The queue can be lost or rebuilt. The application's durable state is in
PostgreSQL:

- `discovery_runs` — one source collection execution.
- `discovery_events` — a repository seen by a source/run, with rank and stars
  gained.
- `repository_processing` — aggregate state for a repository/revision.
- `processing_tasks` — one durable unit of work.
- `processing_task_events` — state transitions and diagnostics.
- `llm_provider_state` — shared circuit breaker.
- `summary_sections` / `project_summaries` — outputs.
- `sync_cursors` — incremental API cursors/ETags.

A task is created before enqueueing the job. The job carries the task ID. The
worker updates the task row and the job result. On startup, reconcile:

- `running` tasks whose lease expired → `pending` (retry) or `failed` after max
  attempts.
- jobs without a task → create/repair a task.
- tasks without a job and still pending → enqueue.
- terminal tasks → ensure the output reference exists.

---

## 3. Repository lifecycle

```mermaid
stateDiagram-v2
    [*] --> discovered
    discovered --> known: identity/metadata synced
    known --> queued: missing/stale inputs
    known --> ready: valid cache, no changes
    queued --> running: worker lease
    running --> succeeded: output stored
    running --> retrying: transient/rate limit
    retrying --> queued: backoff elapsed
    running --> blocked: auth/quota/provider outage
    blocked --> queued: key fixed/provider healthy
    running --> failed: permanent error/attempts exhausted
    running --> skipped: unsupported/too large/no-op
    running --> canceled: user/admin action
    succeeded --> stale: revision/input changed
    stale --> queued: affected tasks only
    failed --> queued: manual retry
    canceled --> queued: manual retry
```

Aggregate `repository_processing.state` is derived from its tasks:

| Aggregate state | Meaning |
|---|---|
| `discovered` | Seen, not yet enriched. |
| `queued` | Work is waiting. |
| `processing` | At least one task is running. |
| `ready` | All required tasks succeeded and outputs are current. |
| `partial` | Some optional tasks skipped/failed; core content available. |
| `blocked` | LLM-dependent work paused by provider state. |
| `failed` | Required task failed permanently. |
| `stale` | Inputs changed; refresh not yet complete. |

The UI displays the aggregate plus per-section status. It never shows a blank
project while work is pending; it shows the known facts and "summary pending."

---

## 4. Task identity and deduplication

A task is uniquely identified by:

```text
(repository_id,
 revision,
 task_type,
 locale,
 purpose,
 prompt_version,
 model,
 thinking_level,
 input_hash)
```

Rules:

- `INSERT ... ON CONFLICT DO NOTHING` creates at most one task per key.
- The pg-boss job uses a singleton key derived from the same tuple.
- `input_hash` is a SHA-256 over the canonical inputs for that task, not the
  whole repository. A README-only change does not invalidate architecture code
  analysis; a default-branch SHA change does.
- Completed tasks are immutable. A changed input creates a new task, leaving the
  old output available for the current UI until the new one succeeds.
- A manual "force regenerate" creates a task with a nonce in the key and a cost
  warning; it is auditable.

Example task types:

`metadata`, `readme`, `tree`, `releases`, `contributors`, `issues_delta`,
`pulls_delta`, `workspace`, `code_map`, `summary:overview`, `summary:developer`,
`summary:status`, `summary:popularity`, `summary:stack`, `summary:architecture`,
`summary:development`, `summary:contribution`, `translation:fa`, `ranking`.

---

## 5. Discovery vs processing

### 5.1 Discovery

A `discovery.run` is fast and deterministic:

1. Fetch each enabled source with its own adapter and timeout.
2. Parse and validate against fixtures/plausibility checks.
3. Upsert `repositories` by GitHub numeric ID.
4. Record `discovery_events` with source, period, rank, stars gained, and
   `first_seen_at`/`last_seen_at`.
5. Update the user's `daily_discoveries` with available candidates and a
   processing state.
6. Enqueue enrichment/summary tasks for new or stale repositories.
7. Mark the run complete with per-source success/error details.

Discovery never calls the LLM. It should complete even if the provider is down.

### 5.2 New versus known

- **New:** GitHub ID not present in `repositories` (or first seen for this user).
- **Known:** already exists. Do not reprocess by default.

Change detection:

| Signal | Effect |
|---|---|
| `stars/forks/watchers` | Snapshot + ranking only; no LLM. |
| `description/topics/license` | Invalidate overview/stack inputs. |
| `pushed_at` / default branch SHA | Invalidate code-dependent sections and workspace. |
| README/manifest hash | Invalidate affected sections only. |
| Issues/PRs `updated_at` | Refresh counts; summarize changed items on demand. |
| Model/prompt/schema | New cache key; old outputs remain readable. |
| User force refresh | Explicit regeneration with cost warning. |

---

## 6. Concurrency and backpressure

Defaults (configurable; lower on the shared test server):

| Limit | Default | Shared-server default |
|---|---|---|
| Worker global concurrency | 4 | 2 |
| Background LLM concurrency | 2 | 1 |
| Agent concurrency | 2 | 1 |
| GitHub API concurrency | 4 | 2 |
| Per-repository ordering | metadata → workspace → code map → summaries | same |
| Queue depth warning | 500 | 200 |
| Queue depth pause enrichment | 2,000 | 500 |

Rules:

- Independent repositories run in parallel; tasks within one repository that
  depend on each other run in order.
- Use a token-bucket/semaphore per provider and per GitHub resource.
- If the queue is saturated, discovery still records candidates but enrichment
  slows; do not drop work silently.
- Agent chat has priority P0 and its own concurrency; it must not be starved by
  bulk summaries, but it also must not exceed the provider limit.
- On the shared server, agent concurrency is 1 and background LLM concurrency is
  1 to protect memory and provider quota.

---

## 7. Failure classification and recovery

| Category | Detection | State | Retry |
|---|---|---|---|
| `auth_invalid` | 401/403 invalid/revoked key | provider `blocked`; tasks `blocked` | No automatic retry; resume after key change. |
| `quota_exhausted` | 402/credit error/plan limit | provider `blocked` or `degraded` | Retry after reset/top-up/key; preserve tasks. |
| `rate_limited` | 429/retry-after | task `retrying` | Exponential backoff + jitter. |
| `transient` | 5xx, timeout, reset | task `retrying` | Bounded exponential backoff. |
| `invalid_output` | Schema validation failure | one repair, then `failed` | One repair attempt. |
| `content_unsupported` | Too large/binary/unsupported | `skipped`/`partial` | No infinite retry. |
| `canceled` | User/admin/shutdown | `canceled` | Manual requeue. |

Provider state:

```text
llm_provider_state(provider, status, reason, last_error_category,
                   reset_at, checked_at, updated_at)
```

- `healthy`: normal.
- `degraded`: some failures/rate limits; reduce concurrency.
- `blocked`: auth/quota; pause LLM tasks.

When the owner saves a validated key, the web/worker:

1. clears `blocked` (or sets `healthy` after a successful test);
2. enqueues pending/blocked LLM tasks;
3. does not touch succeeded tasks;
4. records an audit event.

A provider outage does not alter discovery data, completed summaries, chats, or
rankings that do not require LLM.

---

## 8. Progressive UI

- `GET /discoveries` returns the current list immediately with
  `processing_state` per project.
- `GET /discoveries/runs/:id` returns source status/counts.
- The UI subscribes to SSE or polls every few seconds while a run is active.
- Summary sections render as they become available; skeletons are per section,
  not a full-page blocker.
- A provider-blocked banner explains what happened and links to Settings.
- The UI never offers "retry" for work that is already running; it shows
  progress and allows cancellation where appropriate.
- After a page reload, state is reconstructed from the database, not from
  in-memory job state.

---

## 9. Observability and admin

Metrics:

- tasks by state, task type, and age;
- queue depth and oldest pending task;
- job attempts/failures/retries;
- provider health and last error;
- LLM tokens/cost per purpose;
- cache hit/miss;
- discovery source success/latency;
- workspace disk usage.

Admin actions:

- retry a failed task;
- cancel a running task (owner);
- pause/resume a queue;
- force a discovery run;
- clear a provider block after a fix;
- view recent errors with request/run IDs;
- view rate-limit state.

Audit every manual action.

---

## 10. Testing requirements

| Scenario | Expected |
|---|---|
| Same discovery run twice | No duplicate repositories/events/tasks. |
| Duplicate job delivery | One output, idempotent writes. |
| Worker killed mid-task | Task reclaimed/retried; no partial summary published. |
| Invalid key at 50% of batch | Provider blocked; completed tasks remain; pending tasks resume after key fix. |
| Quota exhausted | Same as invalid key; clear banner. |
| Provider 5xx | Backoff; no permanent failure until attempts exhausted. |
| Unchanged repo next day | No LLM call; snapshot/ranking only. |
| README-only change | Only affected sections regenerate. |
| Model change | New cache key; old summary readable; no mass regeneration. |
| 500 queued tasks | UI responsive; concurrency limits respected. |
| Agent chat during bulk summaries | Agent gets priority; provider limits respected. |
| Migration/restart | Reconciliation leaves no orphan tasks. |

Tests use a real PostgreSQL via Testcontainers, a fake LLM provider, fixture
GitHub responses, and a controllable clock. Provider failure tests must assert
persisted state, not only returned errors.

---

## 11. Open questions

- Exact default queue depth thresholds after real usage.
- Whether to run the worker as one process or separate discovery/LLM workers on
  a larger host (the modular code should allow it).
- Whether automatic retry after quota reset is safe for the owner's plan.
- Whether failed tasks older than N days should be archived rather than kept
  for manual retry.
