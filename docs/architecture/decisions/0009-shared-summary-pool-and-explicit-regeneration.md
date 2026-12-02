# ADR-0009: Shared summaries, owner-scoped preferences, explicit regeneration

| Field | Value |
|---|---|
| Status | Accepted |
| Date | 2026-12-03 |
| Related | ADR-0007, ADR-0008 |

## Context

Foundational Stage 5 behavior regenerated a summary when a repository's
`pushed_at` moved, which can spend tokens on irrelevant commits. Repository
profiles are also useful to every reader even when only one owner paid for their
generation. User-specific preferences and credentials must not become
repository ownership.

## Decision

- Keep project metadata and the canonical latest summary **global/shared**.
- Scope saved repositories, feedback, LLM settings, and generation attribution
  by `owner_key`.
- Store immutable `summary_versions` with model/revision/generated-by metadata;
  migrate existing summaries into the history.
- Separate discovery/update detection from summary generation. A newer
  `pushed_at` only marks the profile outdated. Only an explicit authenticated
  **Update summary** action queues an LLM task.
- Use the requesting owner's settings/key/model for manual generation.
- Prevent duplicate same-project summary work with a partial unique index and
  in-flight task lookup.
- Preserve the previous summary on provider failure.

## Consequences

- Readers can use the shared catalog without an LLM key.
- Repository updates cost no tokens by default.
- Owners pay only when they choose to regenerate; model attribution makes
  generation quality traceable.
- The demo is still single-owner auth; owner-scoped columns are the migration
  path for multi-user accounts.
- Summary history storage grows with explicit regenerations, not with every
  repository push.
