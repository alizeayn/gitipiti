# Freshness, Summary Throughput, and Snapshot Latency

| Field | Value |
|---|---|
| Status | Implemented Stage 5 |
| Related | [discovery and recommendations](discovery-and-recommendations.md), [agent chat](agent-chat.md), [ADR-0008](decisions/0008-performance-and-freshness.md) |

## 1. Freshness and sorting

- `projects` stores `pushed_at`, `github_created_at`, `github_updated_at`, and
  `metadata_checked_at`.
- `listProjects({ sort })` supports:
  - `recent` — `pushed_at`, then `github_updated_at`, then discovery time;
  - `new` — GitHub creation time, falling back to discovery time only for legacy
    rows without GitHub metadata;
  - `discovered` — local collection time;
  - `recommended` — affinity/exploration ranking.
- The Discover default is Recent. For you remains a separate view.
- Discovery reserves slots for current Trending/Explore metadata refreshes, then
  unseen candidates, then stale known candidates. It also refreshes up to 40
  stale known repositories per run.
- A background metadata backfill refreshes old rows after deployment and keeps
  `metadata_checked_at` current. Removed/HTTP 404/451 repositories are recorded
  as checked rather than retried forever.
- Search has fresh (`pushed`, sort updated) and new (`created`, sort updated)
  lanes in addition to star-ranked quality results.

## 2. Summary throughput

Current path:

1. Worker claims a summary task in one of two summary lanes.
2. README and top-level paths are fetched in parallel.
3. Three bilingual section groups are generated in parallel:
   - overview + problem
   - status + traction + stack
   - architecture + contribution
4. Each completed group merges into `summary_sections` and sets status
   `partial`; the project detail UI can render available sections immediately.
5. When all groups complete, the row becomes `ready` with the full profile.
6. A summary backfill loop queues pending projects in small batches, so deferred
   projects eventually receive summaries without another discovery run.

Configuration: `SUMMARY_CONCURRENCY` defaults to 2; each project issues three
parallel model calls. `SUMMARY_BACKFILL_BATCH` (8) and
`SUMMARY_BACKFILL_THRESHOLD` (4) control replenishment.

The measured median dropped from ~42.4 s to ~16.7 s per model group; 219 summary
tasks had a median of 19 s, while two workers double project-level throughput. First useful sections can be
shown before the full profile is ready.

## 3. Repository snapshots

`prepareWorkspace` now separates the source snapshot from activity data:

1. A persistent bare mirror lives at `<project>/mirror.git`.
2. First preparation clones the mirror once; later checks fetch only the default
   branch depth-1. A GitHub HEAD check makes unchanged refresh requests
   sub-second.
3. `git archive <revision>` extracts into a versioned `source-<sha>` directory
   and atomically updates `project_workspaces.path`.
4. Source readiness is independent of issue/PR/release/commit fetching.
5. A separate `activity` task syncs issues/PRs into PostgreSQL in the activity
   lane and updates `activity_status`.
6. Workspace tasks run in two lanes (`WORKSPACE_CONCURRENCY=2`), separate from
   discovery/manual control and summary lanes.
7. `prepare_duration_ms`, `last_checked_at`, and activity state are stored for
   the UI and benchmarks.
8. The chat header provides “Check for updates”; unchanged snapshots return
   immediately, changed snapshots are refreshed in the background.

The agent service remains one long-lived process. It caches the model runtime by
credential hash (bounded, 15-minute TTL) while keeping one project-scoped Pi
session/session directory per project. A workspace revision change invalidates
the chat session so stale file context is not reused.

## 4. Limits

- First downloads of very large repositories are network-bound and may exceed
  10 seconds. The 10-second target applies to source-ready typical repositories,
  not arbitrary multi-gigabyte repositories.
- Activity data is eventually consistent and may be syncing after source-ready.
- Summary backfill is intentionally bounded; a large collection drains over
  time.
- Two workspace lanes are a starting point, not a per-project sandbox system.
