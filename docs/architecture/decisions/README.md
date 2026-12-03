# Architecture Decision Records

An ADR captures a decision that is costly to reverse or that shapes multiple
components. ADRs are immutable once accepted: supersede rather than rewrite.
Proposed ADRs are for owner review; update the status when accepted.

| ADR | Title | Status |
|---|---|---|
| [0001](0001-application-stack.md) | Application stack and worker topology | Proposed |
| [0002](0002-data-and-repository-storage.md) | Data store and repository storage strategy | Proposed |
| [0003](0003-pi-agent-isolation.md) | Pi Agent isolation and tool policy | Proposed |
| [0004](0004-authentication-and-secrets.md) | Authentication and credential management | Proposed |
| [0005](0005-llm-configuration-and-background-processing.md) | LLM configuration and durable background processing | Proposed |
| [0006](0006-shared-server-isolation.md) | Shared test server isolation and deployment | Proposed |
| [0007](0007-discovery-scaling-and-recommendations.md) | Scale discovery asynchronously and personalize with explicit exploration | Accepted |
| [0008](0008-performance-and-freshness.md) | Freshness, bounded parallelism, and cached snapshots | Accepted |
| [0009](0009-shared-summary-pool-and-explicit-regeneration.md) | Shared summary pool and explicit owner-funded regeneration | Accepted |
| [0010](0010-public-browse-user-ownership-and-summary-contributions.md) | Public browse, user ownership, and shared summary contributions | Proposed |
| [0011](0011-public-previews-and-reusable-summary-generation.md) | Public previews and reusable, budgeted summary generation | Accepted |

## Template

```markdown
# ADR-NNNN — Title

- Status: Proposed / Accepted / Superseded / Rejected
- Date: YYYY-MM-DD
- Deciders:
- Related:

## Context

## Decision

## Rationale

## Consequences

## Alternatives considered

## Follow-ups
```
