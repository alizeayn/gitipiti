# ADR-0002 — Data Store and Repository Storage Strategy

- **Status:** Proposed
- **Date:** 2026-11-30
- **Deciders:** Project owner
- **Related:** [`spec.md`](../../../spec.md) §8–10; [schema draft](../../database/schema-draft.md)

## Context

The system needs persistent project identity, repository metadata, issues, PRs,
summaries, chat history, feedback, LLM settings, and durable processing state. It
also needs to let an agent inspect real source code without hallucinating. Options
included GitHub API-only access, tarballs, shallow clones, partial clones, bare
mirrors, and a full local copy of every tracked repository. Database options
included SQLite, PostgreSQL, and a dedicated vector store.

## Decision

**Database:** PostgreSQL 18 as the system of record, with Drizzle ORM and
`pg-boss` for jobs. No Redis in v1. Enable `pg_trgm` and full-text search;
`pgvector` is optional later. No dedicated vector database.

**Repository storage:**

- Metadata-only by default; do not clone every tracked repository.
- On-demand shallow clone (`--depth=1`, single branch, no tags, no submodules,
  no LFS smudge) for projects that need code investigation.
- Export a **sanitized, read-only workspace** (no `.git`, no credentials) for the
  agent.
- Fetch specific PR/commit refs on demand for diffs/history.
- Build a tree-sitter code map and use ripgrep; no vector index in v1.
- Enforce per-repo and total disk quotas, LRU eviction, and skip/partial analysis
  for huge repositories.
- The backend clone and agent workspace are separate.

## Rationale

- PostgreSQL provides transactions, JSONB, FTS, constraints, and a mature backup
  story without another datastore.
- pg-boss avoids Redis operational overhead on a small shared server.
- GitHub API-only is too rate-limited and lacks history/blame/grep ergonomics.
- Full mirrors of hundreds of repos consume unbounded disk and create a larger
  credential/hook surface.
- Shallow clones give the agent a real working tree at predictable cost.
- A sanitized export removes `.git` credential/hook risks and makes the agent
  workspace immutable.
- Lexical/tree-sitter retrieval is more deterministic and cheaper than embeddings
  for v1; OpenCode Go has no embedding models at review time.

## Consequences

Positive:

- One database to back up, monitor, and migrate.
- Storage grows with actual use; inactive projects do not consume disk.
- Agent sees a clean snapshot; no repository-controlled config/hooks.
- No separate vector infrastructure.

Negative:

- Shallow clones lack full history/blame; specific refs must be fetched.
- Re-cloning on revision change costs time/bandwidth; mitigated by cache/eviction.
- Large repos may require partial analysis.
- Postgres queue throughput is lower than Redis at high scale; acceptable for a
  personal tool.

## Alternatives considered

| Alternative | Why not chosen |
|---|---|
| SQLite | Weak concurrent web/worker story, no pg-boss, less operational maturity for a server deployment. |
| Prisma | Heavier runtime/cold start; Drizzle is SQL-first and lighter. |
| Redis + BullMQ | Another service to operate on a constrained host; no measured need yet. |
| GitHub API-only code access | Rate limits, file caps, no blame/history, slow agent loops. |
| Full bare mirror per repo | Disk heavy; unnecessary for one-off exploration. |
| Partial clone + sparse checkout | Useful later; more complexity for v1. |
| Dedicated vector DB | Unjustified at personal scale; adds sync/consistency burden. |

## Follow-ups

- Measure clone size/time and tune quotas after Stage 2.
- Add partial clone/sparse checkout if large-repo support becomes a pain point.
- Revisit pgvector only after lexical retrieval proves insufficient.
