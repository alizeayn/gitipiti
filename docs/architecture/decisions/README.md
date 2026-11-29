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
