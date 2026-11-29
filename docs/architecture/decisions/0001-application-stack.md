# ADR-0001 — Application Stack and Worker Topology

- **Status:** Proposed
- **Date:** 2026-11-30
- **Deciders:** Project owner
- **Related:** [`spec.md`](../../../spec.md) §7, §18

## Context

The frontend must be React/Next.js. The backend, database, and background
processing technology were undecided. The system needs a Pi Agent runtime
(TypeScript SDK), GitHub ingestion, LLM summarization, durable background jobs, a
PWA, and a shared-server deployment with tight resource limits. FastAPI was
suggested as a possible backend.

## Decision

Use a TypeScript monorepo with:

- **Next.js 16 App Router** for UI, authentication, API/BFF, and streaming.
- **A separate Node.js worker** for all long-running and scheduled work.
- **A separate agent service** embedding a pinned Pi package (ADR-0003).
- **PostgreSQL + Drizzle + pg-boss** as the data and job layer (ADR-0002).
- **Shared TypeScript packages** for domain logic, GitHub, LLM, database, UI,
  i18n, config, and testing.
- **No FastAPI service in v1.**

If a future feature genuinely needs Python's ML/data ecosystem, add a narrow
Python service behind the same queue/API boundary. Do not split the whole backend.

## Rationale

- One language across frontend, worker, agent, and shared types.
- Pi is a TypeScript SDK; native integration avoids an unnecessary RPC boundary.
- Zod schemas and inferred types reduce API/database drift.
- One deployable stack is easier to operate on a 2 vCPU shared server.
- Next.js request handlers are not used for long jobs; the worker isolates them.
- FastAPI would add a second runtime, auth/session duplication, and deployment
  overhead without a current requirement.

## Consequences

Positive:

- Faster iteration, fewer boundary bugs, simpler CI/CD and documentation.
- Shared domain logic and test fixtures.
- Clear worker/agent isolation for untrusted work.

Negative:

- Python ML libraries are not directly available; a future service may be needed.
- Next.js route handlers need discipline to avoid becoming a monolith.
- TypeScript/Node memory usage must be controlled on the shared host.

## Alternatives considered

| Alternative | Why not chosen |
|---|---|
| FastAPI backend + Next.js frontend | More services, duplicated auth/types, Pi still needs a Node boundary, higher ops cost for v1. |
| Separate Fastify/Hono API + Next.js | Cleaner API boundary but more deploy complexity; can extract later if needed. |
| Next.js-only with background `after()`/cron | Not reliable for long, resumable, parallel jobs; no durable queue/state. |
| Serverless functions | Poor fit for repo workspaces, long agent runs, and shared-server constraints. |

## Follow-ups

- Stage 1 scaffold with strict package boundaries.
- ADR for extracting an API service if the route surface outgrows the BFF.
- Enforce "no long jobs in request handlers" in code review.
