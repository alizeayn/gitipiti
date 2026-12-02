# Database Schema Draft

| Field | Value |
|---|---|
| Status | Draft target + implemented Stage 3 subset; not a migration |
| Stage | Stage 5 |
| Database | PostgreSQL 18 |
| ORM | Drizzle ORM |
| Related | [`spec.md`](../../spec.md) §8; [background processing](../architecture/background-processing.md); [LLM configuration](../architecture/llm-configuration.md) |

This document describes the intended data model. Exact column names, constraints,
and indexes will be finalized in Drizzle migrations during Stage 1–3. The draft
is intentionally explicit about identity, state, caching, and failure recovery.

---

## 1. Principles

1. **Stable internal identity.** Every project has an internal UUID (prefer
   UUIDv7) that never changes. GitHub's numeric repository ID is the durable
   external key; `owner/name` is mutable and may redirect after a rename.
2. **Global repository cache, user-specific project state.** Repository data is
   shared cache. Feedback, chats, preferences, and tracked-project state are
   user-scoped.
3. **Raw evidence + normalized fields.** Store the raw GitHub payload (or a
   compressed copy) for audit/reprocessing, and normalized columns for queries.
4. **Durable background state.** Queue jobs are not the source of truth. Store
   discovery runs, tasks, attempts, errors, and outputs.
5. **Content-addressed caching.** Summary/cache keys include revision, locale,
   prompt/schema version, model, thinking level, and input hash.
6. **Secrets are not ordinary rows.** Encrypted credentials have their own table
   and master key outside the database.
7. **Forward-only migrations.** Every schema change is reviewed and tested.
8. **JSONB for shape-shifting data; columns for filters/sorts.**
9. **Soft delete user-visible data; hard delete on explicit privacy request.**
10. **Timestamps are `timestamptz`; all external times are UTC.**

---

## 1.1 Implemented discovery and recommendation tables

The demo creates these tables idempotently in `lib/schema.ts`. The activity
tables are the authoritative read model for chat issue/PR questions; the agent
reaches them only through the authenticated internal API. Discovery/recommendation
columns and events below are implemented in the same demo schema.

### `issues`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `project_id` | uuid FK → `projects` | Cascade delete. |
| `number` | integer | Unique per project. |
| `title`, `state` | text | GitHub state (`open`/`closed`). |
| `author` | text nullable | GitHub login. |
| `labels` | jsonb | String array. |
| `body` | text | Truncated to 6,000 characters. |
| `comments_count` | integer | |
| `created_at_gh`, `updated_at_gh`, `closed_at_gh` | timestamptz nullable | GitHub timestamps. |
| `html_url` | text | |
| `synced_at` | timestamptz | Last upsert. |

Unique `(project_id, number)`; index `(project_id, state, updated_at_gh desc)`.

### `pull_requests`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `project_id` | uuid FK → `projects` | Cascade delete. |
| `number` | integer | Unique per project. |
| `title`, `state` | text | |
| `draft`, `merged` | boolean | |
| `author` | text nullable | |
| `labels` | jsonb | |
| `body` | text | Truncated to 6,000 characters. |
| `additions`, `deletions`, `changed_files` | integer | Best-effort from the GitHub list payload. |
| `review_decision` | text nullable | Reserved for GraphQL enrichment. |
| `created_at_gh`, `updated_at_gh`, `merged_at_gh`, `closed_at_gh` | timestamptz nullable | |
| `html_url` | text | |
| `synced_at` | timestamptz | |

Unique `(project_id, number)`; index
`(project_id, state, merged, updated_at_gh desc)`.

### `repository_sync`

One row per project: `project_id` PK/FK, `issues_synced_at`,
`pulls_synced_at`, `error`, and `updated_at`. A failed fetch leaves the previous
timestamp in place and records the error rather than silently claiming fresh
data.

### Discovery and recommendation additions

- `projects.sources text[]`, `is_manual`, `last_discovered_at`,
  `github_created_at`, `github_updated_at`, `metadata_checked_at`,
  `recommendation_score`, `recommendation_reason jsonb`, and
  `recommendation_updated_at`; indexes on recommendation, pushed, created, and
  metadata-check timestamps.
- `discovery_runs.trigger`, `added`, `deferred`, `limit_count`, and `sources
  jsonb`; statuses `queued`/`running`/`succeeded`/`partial`/`failed`.
- `discovery_events(run_id, project_id, source, rank, stars_gained, is_new,
  captured_at)` with unique `(run_id, project_id, source)`.
- `processing_tasks.project_id` is nullable for discovery/manual work;
  `payload jsonb` carries run/repository input; `priority` orders pending work.
  The pick index is `(status, priority desc, created_at)`.

### `project_workspaces`

The demo adds `context_version` (currently `3`) to force a one-time re-prepare
when the snapshot/data contract changes; `status`, `path`, `revision`,
`size_bytes`, and `error` remain. See
[`lib/schema.ts`](../../lib/schema.ts) for the exact DDL.

---

## 2. Entity relationship diagram

```mermaid
erDiagram
    users ||--o{ projects : owns
    users ||--o{ user_interests : has
    users ||--o{ llm_credentials : stores
    users ||--o{ llm_model_configs : configures

    repositories ||--o{ projects : tracked_as
    repositories ||--o{ repository_snapshots : has
    repositories ||--o{ issues : has
    repositories ||--o{ pull_requests : has
    repositories ||--o{ releases : has
    repositories ||--o{ contributors : has
    repositories ||--o{ repo_workspaces : materializes
    repositories ||--o{ sync_cursors : tracks
    repositories ||--o{ repository_processing : tracks
    repositories ||--o{ processing_tasks : queues
    repositories ||--o{ discovery_events : appears_in

    discovery_runs ||--o{ discovery_events : records
    processing_tasks ||--o{ processing_task_events : emits

    projects ||--o{ project_summaries : has
    projects ||--o{ chat_threads : has
    projects ||--o{ project_feedback : receives
    projects ||--o{ recommendation_scores : scored_by
    projects ||--o{ project_memory : remembers
    projects ||--o{ daily_discoveries : listed_in

    project_summaries ||--o{ summary_sections : contains
    summary_runs ||--o{ project_summaries : produces

    chat_threads ||--o{ chat_messages : contains
    chat_threads ||--o{ agent_runs : executes
    agent_runs ||--o{ agent_tool_calls : records

    llm_credentials ||--o{ llm_model_configs : authorizes
```

---

## 3. Identity and users

### `users`

Managed/extended with Better Auth. Application fields:

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | UUIDv7. |
| `email` | citext unique | Login. |
| `name` | text | Display. |
| `role` | enum(`owner`,`member`,`admin`) | v1 owner. |
| `locale` | text | `en`/`fa`. |
| `timezone` | text | Default `Asia/Tehran`. |
| `theme` | enum(`system`,`light`,`dark`) | Preference. |
| `numeral_style` | enum(`locale`,`latin`) | Persian digits preference. |
| `calendar` | enum(`gregorian`,`persian`) | Display preference. |
| `created_at`, `updated_at`, `last_login_at` | timestamptz | Audit. |

Better Auth owns `sessions`, `accounts`, `verifications`, and password hashing.
Do not duplicate or reimplement its session logic.

---

## 4. Repositories and discovery

### `repositories`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | Internal. |
| `github_id` | bigint unique | Durable external identity. |
| `node_id` | text | GraphQL node ID. |
| `owner_login`, `name`, `full_name` | text | `full_name` indexed case-insensitively. |
| `html_url`, `homepage` | text | |
| `description` | text | |
| `topics` | text[] | GIN index. |
| `primary_language` | text | |
| `license_spdx` | text | |
| `default_branch` | text | |
| `is_fork`, `is_archived`, `is_template`, `is_private` | boolean | |
| `stars`, `forks`, `watchers`, `open_issues`, `open_pull_requests` | integer | Latest snapshot values. |
| `size_kb` | integer | GitHub size. |
| `github_created_at`, `github_updated_at`, `pushed_at` | timestamptz | GitHub timestamps. |
| `raw` | jsonb | Last canonical API payload. |
| `etag` | text | Conditional requests. |
| `fetched_at` | timestamptz | |
| `created_at`, `updated_at` | timestamptz | Local. |

Indexes: unique `github_id`; `lower(full_name)`; `pushed_at`; GIN `topics`;
`primary_language`.

### `repository_snapshots`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `repository_id` | uuid FK | |
| `captured_at` | timestamptz | |
| `stars`, `forks`, `watchers`, `open_issues`, `open_pull_requests` | integer | |
| `contributors_count` | integer | Optional. |
| `commits_30d` | integer | Optional. |
| `release_count` | integer | Optional. |
| `default_branch_sha` | text | Revision. |
| `raw` | jsonb | Extra signals. |

Unique `(repository_id, captured_at)`; index `(repository_id, captured_at desc)`.
Retention: daily 90 days, weekly 2 years, then aggregate.

### `discovery_runs`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `source` | enum(`trending`,`explore`,`search`,`manual`) | |
| `period` | enum(`daily`,`weekly`,`monthly`,`snapshot`) | |
| `language` | text nullable | Filter. |
| `status` | enum(`running`,`succeeded`,`partial`,`failed`) | |
| `started_at`, `finished_at` | timestamptz | |
| `candidates_count`, `new_count`, `known_count`, `error_count` | integer | |
| `source_errors` | jsonb | Per-source diagnostic. |
| `raw_ref` | text | Path/hash of raw HTML/JSON. |
| `created_by` | uuid FK users nullable | Manual runs. |

Index `(started_at desc)`, `(status)`.

### `discovery_events`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `run_id` | uuid FK | |
| `repository_id` | uuid FK | |
| `source` | enum | |
| `period` | enum | |
| `rank` | integer | |
| `stars_gained` | integer | From page/search. |
| `first_seen_at` | timestamptz | |
| `metadata` | jsonb | Raw candidate. |

Unique `(run_id, repository_id, source, period)`; index
`(repository_id, first_seen_at)`.

### `daily_discoveries`

User-facing daily list projection.

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `user_id` | uuid FK | |
| `project_id` | uuid FK | |
| `date` | date | Local date. |
| `rank` | integer | |
| `score` | numeric | |
| `reason` | jsonb | Component explanation. |
| `source` | jsonb | Which discovery source(s). |
| `summary_status` | text | Denormalized for fast UI. |
| `created_at` | timestamptz | |

Unique `(user_id, date, project_id)`; index `(user_id, date, rank)`.

---

## 5. Projects and summaries

### `projects`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | Stable internal project UUID. |
| `user_id` | uuid FK | |
| `repository_id` | uuid FK | |
| `status` | enum(`tracked`,`saved`,`hidden`,`archived`) | |
| `source` | enum(`trending`,`explore`,`search`,`manual`,`import`) | |
| `pinned` | boolean | |
| `notes` | text | User notes. |
| `first_seen_at`, `last_seen_at`, `last_viewed_at` | timestamptz | |
| `created_at`, `updated_at`, `deleted_at` | timestamptz | Soft delete. |

Unique `(user_id, repository_id)`; index `(user_id, status, last_viewed_at)`.

### `project_summaries`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `project_id` | uuid FK | |
| `repository_id` | uuid FK | |
| `revision_sha` | text | Default branch revision. |
| `locale` | text | `en`/`fa`. |
| `schema_version` | text | |
| `prompt_version` | text | |
| `model` | text | Resolved model. |
| `thinking_level` | text | |
| `input_hash` | text | Composite. |
| `content` | jsonb | Composed sections. |
| `evidence` | jsonb | Citations. |
| `confidence` | numeric | |
| `status` | enum(`pending`,`partial`,`ready`,`stale`,`failed`) | |
| `generated_at`, `stale_at` | timestamptz | |
| `summary_run_id` | uuid FK | |

Unique `(repository_id, revision_sha, locale, schema_version, prompt_version,
model, thinking_level)`; index `(project_id, locale, status)`.

### `summary_sections`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `summary_id` | uuid FK | |
| `section_key` | text | overview, architecture, etc. |
| `content` | jsonb | |
| `evidence` | jsonb | |
| `input_hash` | text | |
| `prompt_version`, `model`, `thinking_level` | text | |
| `generated_at`, `stale_at` | timestamptz | |

Unique `(summary_id, section_key)`; index `(summary_id)`.

### `summary_runs`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `project_id`, `repository_id` | uuid FK | |
| `revision_sha` | text | |
| `purpose` | text | `project_profile`, etc. |
| `model`, `thinking_level`, `prompt_version`, `schema_version` | text | |
| `status` | enum(`running`,`succeeded`,`failed`,`blocked`,`canceled`) | |
| `input_tokens`, `output_tokens`, `cost_usd` | numeric | |
| `latency_ms` | integer | |
| `error_category`, `error_message` | text | Sanitized. |
| `started_at`, `finished_at` | timestamptz | |

---

## 6. Processing state

### `repository_processing`

One aggregate row per repository/revision.

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `repository_id` | uuid FK | |
| `desired_revision_sha` | text | Latest seen. |
| `processed_revision_sha` | text | Last fully processed. |
| `state` | enum(`discovered`,`queued`,`processing`,`ready`,`partial`,`blocked`,`failed`,`stale`) | |
| `required_tasks`, `completed_tasks`, `failed_tasks`, `blocked_tasks` | integer | |
| `last_error_category` | text | |
| `next_retry_at` | timestamptz | |
| `updated_at` | timestamptz | |

Unique `(repository_id, desired_revision_sha)`; index `(state, next_retry_at)`.

### `processing_tasks`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `repository_id` | uuid FK | |
| `project_id` | uuid FK nullable | Some tasks are global. |
| `revision_sha` | text | |
| `task_type` | text | metadata, workspace, summary:overview, etc. |
| `purpose` | text | LLM purpose or null. |
| `locale` | text nullable | |
| `prompt_version`, `model`, `thinking_level` | text nullable | |
| `input_hash` | text | |
| `dedup_key` | text unique | Composite key hash. |
| `state` | enum(`pending`,`running`,`succeeded`,`retrying`,`blocked`,`failed`,`skipped`,`canceled`) | |
| `attempts`, `max_attempts` | integer | |
| `priority` | integer | |
| `error_category`, `error_message` | text | Sanitized. |
| `output_ref` | text/jsonb | Summary/workspace/id. |
| `lease_owner`, `lease_expires_at` | text/timestamptz | |
| `next_retry_at` | timestamptz | |
| `started_at`, `finished_at`, `created_at`, `updated_at` | timestamptz | |

Indexes: unique `dedup_key`; `(state, priority, next_retry_at)`;
`(repository_id, revision_sha)`; `(task_type, state)`.

### `processing_task_events`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `task_id` | uuid FK | |
| `from_state`, `to_state` | text | |
| `attempt` | integer | |
| `error_category` | text nullable | |
| `metadata` | jsonb | |
| `created_at` | timestamptz | |

Append-only; index `(task_id, created_at)`.

### `llm_provider_state`

| Column | Type | Notes |
|---|---|---|
| `provider` | text PK | `opencode-go`. |
| `status` | enum(`healthy`,`degraded`,`blocked`) | |
| `reason` | text | Sanitized. |
| `last_error_category` | text | |
| `reset_at` | timestamptz nullable | |
| `checked_at`, `updated_at` | timestamptz | |

---

## 7. GitHub content cache

### `issues`

`id` uuid PK; `repository_id`; `github_id` bigint; `number` int;
`title`, `body` text; `state` enum(`open`,`closed`); `author_login`;
`labels` jsonb; `assignees` jsonb; `milestone` text; `comments_count` int;
`is_locked` bool; `created_at_gh`, `updated_at_gh`, `closed_at_gh`;
`html_url`; `raw` jsonb.

Unique `(repository_id, number)`; index `(repository_id, state, updated_at_gh)`.

### `pull_requests`

`id` uuid PK; `repository_id`; `github_id`; `number`; `title`, `body`;
`state`; `is_draft`, `is_merged`; `author_login`; `base_ref`, `head_ref`;
`additions`, `deletions`, `changed_files`; `review_decision`;
`comments_count`, `reviews_count`; `created_at_gh`, `updated_at_gh`,
`merged_at_gh`, `closed_at_gh`; `html_url`; `merge_commit_sha`; `raw` jsonb.

Unique `(repository_id, number)`; index `(repository_id, state, updated_at_gh)`.

### `releases`

`id`; `repository_id`; `github_id`; `tag_name`; `name`; `is_prerelease`;
`published_at_gh`; `body`; `html_url`; `raw`.

Unique `(repository_id, github_id)`.

### `contributors`

`id`; `repository_id`; `login`; `github_id`; `contributions`; `avatar_url`;
`html_url`; `first_seen_at`, `last_seen_at`.

Unique `(repository_id, login)`.

### `api_cache`

`key` text PK; `resource` text; `etag`; `last_modified`; `status_code`;
`headers` jsonb; `body` jsonb/bytea; `fetched_at`; `expires_at`;
`repository_id` nullable.

Index `(resource, fetched_at)`; LRU eviction by `fetched_at`.

### `sync_cursors`

`id`; `repository_id`; `resource`; `cursor`; `page`; `etag`; `last_synced_at`;
`status`; `error`.

Unique `(repository_id, resource)`.

### `repo_workspaces`

`id`; `repository_id`; `revision_sha`; `backend_path`; `workspace_path`;
`size_bytes`; `status`; `last_used_at`; `expires_at`; `error`.

Unique `(repository_id, revision_sha)`; index `(last_used_at)`.

---

## 8. Chat, memory, and feedback

### `chat_threads`

`id` uuid PK; `project_id`; `user_id`; `title`; `locale`;
`pi_session_id`; `status` enum(`active`,`archived`); `last_message_at`;
`created_at`, `updated_at`, `deleted_at`.

Index `(project_id, last_message_at desc)`; `(user_id, last_message_at desc)`.

### `chat_messages`

`id` uuid PK; `thread_id`; `sequence` bigint; `role`
enum(`user`,`assistant`,`system`,`tool`); `content` text;
`content_blocks` jsonb; `language` text; `citations` jsonb;
`model`, `thinking_level`; `input_tokens`, `output_tokens`, `cost_usd`;
`agent_run_id`; `created_at`, `deleted_at`.

Unique `(thread_id, sequence)`; GIN full-text index on content.

### `agent_runs`

`id` uuid PK; `thread_id`; `project_id`; `user_id`;
`status` enum(`queued`,`running`,`succeeded`,`failed`,`blocked`,`canceled`);
`model`, `thinking_level`, `prompt_version`; `workspace_revision`;
`input_tokens`, `output_tokens`, `cost_usd`; `tool_call_count`;
`started_at`, `finished_at`; `error_category`, `error_message`; `trace_id`.

Index `(thread_id, created_at)`; `(status)`.

### `agent_tool_calls`

`id`; `run_id`; `tool_name`; `args_redacted` jsonb; `status`;
`duration_ms`; `result_summary` text; `result_hash`; `created_at`.

Index `(run_id, created_at)`.

### `project_memory`

`id`; `project_id`; `user_id`; `key`; `value`; `source`
enum(`user`,`agent`,`system`); `confidence`; `created_at`, `updated_at`,
`deleted_at`.

Unique `(project_id, key)` where not deleted.

### `project_feedback`

`id`; `project_id`; `user_id`; `value`
enum(`like`,`dislike`,`save`,`hide`,`not_interested`);
`reason_tags` text[]; `context` jsonb; `created_at`.

Index `(user_id, created_at)`; `(project_id, value)`.

### `user_interests`

`id`; `user_id` unique; `topics` jsonb; `languages` jsonb; `weights` jsonb;
`updated_at`.

### `recommendation_scores`

`id`; `user_id`; `project_id`; `date`; `score`; `components` jsonb;
`explanation` text; `model_version`; `created_at`.

Unique `(user_id, project_id, date)`; index `(user_id, date, score desc)`.

---

## 9. LLM settings and usage

### `llm_credentials`

See [LLM configuration](../architecture/llm-configuration.md) §3.

Columns: `id`, `user_id`, `provider`, `label`, `ciphertext`, `nonce`,
`key_version`, `fingerprint`, `last4`, `status`, `last_validated_at`,
`last_error_category`, `created_at`, `updated_at`, `rotated_at`.

Index `(user_id, provider, status)`.

### `llm_model_configs`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `user_id` | uuid FK | |
| `purpose` | text | `discovery_summary`, `project_profile`, `agent_chat`, `translation`, `utility`. |
| `provider` | text | `opencode-go`. |
| `model` | text | `mimo-v2.6-flash`. |
| `thinking_level` | text | `off`/`low`/`medium`/`high`. |
| `temperature` | numeric nullable | |
| `max_output_tokens` | integer | |
| `enabled` | boolean | |
| `updated_by` | uuid | |
| `created_at`, `updated_at` | timestamptz | |

Unique `(user_id, purpose)`.

### `llm_usage`

`id`; `user_id`; `project_id` nullable; `run_id` nullable; `purpose`;
`provider`; `model`; `thinking_level`; `input_tokens`, `output_tokens`,
`cache_read_tokens`, `cache_write_tokens`; `cost_usd`; `latency_ms`;
`status`; `error_category`; `created_at`.

Append-only; index `(created_at)`, `(project_id)`, `(purpose)`.

### `audit_log`

`id`; `actor_user_id`; `action`; `entity_type`; `entity_id`;
`metadata` jsonb (redacted); `ip_hash`; `user_agent_hash`; `created_at`.

Append-only; index `(created_at)`, `(actor_user_id, created_at)`.

---

## 10. Indexes and retention summary

| Data | Retention |
|---|---|
| Repositories/projects | Until deleted by owner. |
| Snapshots | Daily 90 days; weekly 2 years; aggregate after. |
| Issues/PRs | Current + recently updated; full bodies cached while relevant. |
| Raw API cache | TTL by resource; LRU. |
| Summaries | Keep current + historical versions; prune old model versions after N. |
| Processing tasks | Terminal rows 90 days; never delete if output referenced. |
| Chat messages | Until user deletes; export supported. |
| Agent tool calls | 90 days, then aggregate/delete (redacted). |
| LLM usage | 1 year for cost tracking, then aggregate. |
| Audit log | 1 year minimum; longer for security events. |
| Discovery raw HTML | 14–30 days or hashed reference only. |
| Workspaces | LRU/expiry; reproducible. |

Additional indexes:

- `projects(user_id, status, last_viewed_at desc)`;
- `processing_tasks(state, priority, next_retry_at)`;
- `repository_processing(state, next_retry_at)`;
- `chat_messages(thread_id, sequence)`;
- GIN full-text on summaries/issues/PRs/messages;
- `llm_model_configs(user_id, purpose)` unique;
- `discovery_events(repository_id, first_seen_at)`.

---

## 11. Migration policy

- Drizzle schema in `packages/db`; generated SQL committed.
- Migrations run in a one-shot container before web/worker start.
- Forward-only; destructive changes require a backup and a documented plan.
- Test on a copy with realistic data; verify indexes and query plans.
- The app refuses to start if the schema version is incompatible.
- Seed data is idempotent and safe for local/test.

---

## 12. Open schema questions

1. Whether to normalize issue/PR comments and reviews, or keep them in
   `api_cache` and summarize on demand (recommendation: cache + selective
   normalization).
2. Whether to store code maps in PostgreSQL or only on disk (recommendation:
   disk, with metadata/hash in PostgreSQL).
3. Whether `project_summaries` should be per-project or repository-global
   (recommendation: repository/revision-level content, joined to projects).
4. Exact full-text configuration for Persian/Arabic normalization; validate with
   real data.
5. Whether to use table partitioning for snapshots/usage at personal scale
   (recommendation: no until data volume justifies it).
6. Whether to keep multiple historical summary versions in the UI (recommendation:
   keep at least the previous model/revision for comparison and rollback).
