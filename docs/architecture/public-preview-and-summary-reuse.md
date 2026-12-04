# Public Previews and Reusable Summary Generation

| Field | Value |
|---|---|
| Status | Implemented Phase Zero foundation |
| Related | [ADR-0011](decisions/0011-public-previews-and-reusable-summary-generation.md), [shared pool](shared-pool-and-regeneration.md), [`spec.md`](../../spec.md) |

## 1. Access boundary

| Route | Anonymous | Authenticated |
|---|---|---|
| `/` | Public repository previews and filters | Personal discovery feed |
| `/project/:id` | Preview metadata and sign-in prompt | Full shared summary, feedback, save, chat link |
| `/api/public/projects` | Published preview fields only | Same public DTO |
| `/api/projects` | 401 | Owner-scoped feed with feedback/saved state |
| `/api/projects/summaries` | 401 | Explicit batch summary request |
| `/api/projects/:id/regenerate` | 401 | Explicit single-project request |

Preview DTOs never include summary text, recommendation history, chat, keys,
saved/feedback state, or private usage records.

## 2. Missing-summary interaction

A repository without sections renders an explicit empty state, not a queue or
preparation skeleton. The header and empty state both expose **Generate
summary**. Anonymous actions route to `/login?next=/project/:id`; login accepts
only safe same-origin return paths.

Authenticated requests preflight the project state, API-key presence, provider
status, supported summary model, and monthly budget before queueing. Structured
reasons are mapped to a specific Settings explanation; a cached or in-flight
summary is reported without charging again.

## 3. Pagination

`GET /api/projects` and `GET /api/public/projects` accept:

- `sort=recent|new|discovered` (authenticated also `recommended`);
- `limit=1..100`;
- opaque `after` cursor;
- `q`, `source`, `language` filters (authenticated also `manual=true`).

The cursor is bound to its sort order and rejects malformed values. The first
page returns `total`; later pages return `total: null` to avoid an unnecessary
full recount. Keyset predicates use the indexes on the same expressions as the
sort orders.

## 4. Summary policy and budget

Owner settings under `summary_policy`:

```json
{ "mode": "manual", "monthlySummaryLimit": 50 }
```

- Manual mode queues only explicit owner requests.
- Automatic mode lets discovery and backfill queue missing summaries.
- Summary work is never triggered by an anonymous read.
- `summary_generation_usage` reserves one task slot before generation.
- Reservations are idempotent by task ID and transactionally constrained by the
  monthly limit.
- A provider/key failure preserves the task and the reservation; a budget block
  resumes when the owner raises the limit.

This is a single-owner Phase Zero foundation. Real user-scoped policies and keys
remain required before hosted multi-user release.

## 5. Reuse contract

Summary versions store:

- repository revision and revision kind (commit, pushed timestamp, or legacy);
- prompt and schema versions;
- SHA-256 input hash;
- model and generating owner;
- bilingual sections and generation time.

The hash includes stable identity, description, language, topics, README
excerpt, and top-level paths. Popularity counters do not invalidate it. Before
calling a model, the worker checks:

1. the project's current summary and freshness/version metadata;
2. `summary_versions` for the same project/revision/prompt/schema/input hash;
3. only then reservation and generation.

The active-summary partial unique index prevents duplicate tasks. The version
cache-key unique index prevents duplicate rows under concurrent generation.

## 6. Existing limitations

- Public visitors see previews, not full public summaries; publication policy is
  deliberately deferred.
- Multi-user authentication, per-account keys, and per-user quotas are not yet
  implemented; the current key is owner-scoped.
- Summary reuse is repository-local and does not yet federate across instances.
- Summary quality is still limited by the current README/top-level input scope.
