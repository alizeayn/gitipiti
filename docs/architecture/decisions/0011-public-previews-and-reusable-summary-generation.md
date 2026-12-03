# ADR-0011 — Public Previews and Reusable, Budgeted Summary Generation

- **Status:** Accepted for Phase Zero
- **Date:** 2026-12-03
- **Deciders:** Project owner
- **Related:** ADR-0010, [`spec.md`](../../../spec.md), [public preview and summary reuse](../public-preview-and-summary-reuse.md)

## Context

The public platform needs a clean boundary between free repository discovery and
LLM-powered content. It also needs to avoid regenerating summaries that already
exist, including when a user requests summaries for the whole collection or two
users request the same missing summary concurrently. Phase Zero must establish
these foundations without pretending that the current single-owner demo is a
complete multi-user service.

## Decision

### 1. Public repository previews are separate DTOs

Anonymous pages and `/api/public/projects` return only repository discovery
metadata: identity, description, language, stars/forks, topics, timestamps,
sources, and a computed recommendation preview. They never return summary
sections, chat, saved/feedback state, API keys, or any owner-scoped value.

The current public page shows a login prompt instead of a summary. Anonymous
reads must not trigger workspace preparation or an LLM call.

### 2. Discovery is cursor-paginated

The product no longer has a fixed 500-project display cap. Authenticated and
public project feeds use opaque keyset cursors with a 100-row page ceiling. The
count is returned on the first page only; later pages avoid recounting the whole
collection. Indexes cover each supported sort order.

### 3. Summary generation policy is user-controlled

Each owner profile stores a `summary_policy`:

- `manual`: only explicit single-project or batch requests may queue summary work;
- `automatic`: discovery/backfill may queue missing summaries;
- a monthly task limit with a hard ceiling.

Automatic mode never regenerates a current summary. Existing pending automatic
tasks are cancelled when the owner switches back to manual mode.

### 4. Reuse precedes generation

Before a summary task invokes the model, the worker:

1. rechecks whether the project already has a current reusable summary;
2. fetches the source inputs needed for a cache key;
3. checks `summary_versions` by project, source revision, prompt version,
   schema version, and a canonical input hash;
4. reuses a version and updates the canonical project summary if found;
5. only then checks the key, reserves budget, and invokes the model.

The input hash includes stable repository identity, description, language,
topics, README excerpt, and top-level paths. Popularity counters (`stars`,
`forks`, `stars_gained`, trend rank) are prompt context but intentionally do not
invalidate a reusable profile.

A partial unique index allows one active summary task per project, and a unique
partial index prevents duplicate version rows for the same cache key. A second
request therefore reuses the in-flight task or the cached version instead of
paying twice.

### 5. Budgets are reserved atomically

`summary_generation_usage` records each task's owner, project, period, status,
and token usage. Reservation locks the owner's policy row, checks the monthly
count, and inserts a reservation in one transaction. The same task is idempotent.
Actual usage is joined from `llm_calls.task_id` when the task ends. A task that
does not get a reservation is blocked with `summary_budget` and is resumed only
when the limit is increased or the mode changes.

Phase Zero still uses the current single owner key. Per-account authentication
and key storage remain Phase 2 work.

### 6. Agent snapshots exclude nested repository caches

`.repos/**` and `**/.repos/**` are excluded from exported agent workspaces.
These directories are frequently nested checkouts, not target source, and can
be hundreds of megabytes. Snapshots are versioned at context version 4. Existing
snapshots without `.repos` are promoted in place; snapshots containing `.repos`
are rebuilt. Size accounting uses `lstat` and never follows symlinks.

## Consequences

Positive:

- Public discovery does not disclose LLM content or private state.
- Requesting "all missing summaries" cannot resend existing summaries to the
  model, and popularity drift does not invalidate profiles.
- Concurrent requests converge on one task/version and one budget reservation.
- The feed scales beyond one large initial payload; cards receive only the
  overview needed for display.
- Large nested caches no longer break workspace preparation or consume agent
  storage.

Costs and limits:

- The public product currently exposes previews, not public summaries; that is
  an owner decision and can be changed after publication policy exists.
- The current auth layer is still single-owner. Monthly limits are per owner key,
  not yet per authenticated account.
- Summary reuse is scoped to one repository. Cross-installation federation and a
  public moderation policy remain future work.
- A source version change requires fresh generation; a repository with a large
  first snapshot still pays the clone/export cost once.

## Follow-ups

- Bind `summary_policy` and credential records to real user IDs in Phase 2.
- Add a summary-version history/publication UI and moderation policy.
- Add contract/integration tests for the summary cache and quota ledger.
- Evaluate sparse/tarball snapshots for very large repositories.
