# ADR-0008: Prefer freshness, bounded parallelism, and cached snapshots over monolithic prep

| Field | Value |
|---|---|
| Status | Accepted |
| Date | 2026-12-02 |
| Related | ADR-0007, [performance and freshness](../performance-and-freshness.md) |

## Context

The Stage 4 feed optimized recommendation relevance, but GitHub `pushed_at`
was only a small feature and the default view buried recently updated projects.
Summaries ran one at a time and generated all seven bilingual sections in one
request. Workspace preparation cloned/exported a repository, fetched activity
data, and then fetched issues/PRs a second time, blocking source access.

## Decision

- Separate source snapshots from activity synchronization.
- Persist GitHub creation/update metadata and expose explicit recent/new sort
  modes. The default Discover feed is Recent.
- Refresh known repository metadata in the background instead of relying only
  on unseen-first discovery candidates.
- Run summaries in bounded parallel lanes and split the bilingual profile into
  three section groups. Persist partial sections while the full profile
  completes, and continuously backfill pending projects.
- Cache bare mirrors and use a GitHub HEAD check for cheap update detection.
  Version source directories so a refresh is atomic for readers.
- Keep one persistent agent process and project-scoped sessions; cache the model
  runtime only, bounded by key/TTL. Never share context across projects.

## Consequences

- Freshness is correct by default but personalization remains available.
- LLM input tokens increase because section groups share README context; the
  cost is bounded and documented. Output and wall-clock latency improve.
- Large repositories remain network-bound on first snapshot; later checks and
  updates are substantially cheaper.
- Activity data is eventually consistent; the UI exposes its state.
- Additional database columns and background loops increase operational
  surface, but remain inside the existing PostgreSQL/Compose model.
