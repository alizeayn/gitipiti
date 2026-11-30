# ADR-0006 — Shared Test Server Isolation and Deployment

- **Status:** Proposed
- **Date:** 2026-11-30
- **Deciders:** Project owner
- **Related:** [`spec.md`](../../../spec.md) §18; [`deployment.md`](../../operations/deployment.md); [architecture overview](../overview.md)

## Context

The provided test server already hosts other applications: nginx on 80/443, a
host PostgreSQL, Redis, and several unrelated Compose projects/containers. The
host has 2 vCPU, ~3.7 GB RAM, and ~7 GB free disk at review time. The owner
requires the project to run in a dedicated, isolated sandbox with all components
contained, using only the resources it needs and not interfering with other
applications.

## Decision

Deploy as a **dedicated Compose project** (`COMPOSE_PROJECT_NAME=gitipiti`) under
`/opt/gitipiti`, with:

- Its own bridge network and named volumes.
- Its own PostgreSQL container; no host Postgres/Redis reuse.
- Only `web` bound to `127.0.0.1:<dedicated-port>`; existing nginx adds one
  vhost. Do not bind 80/443.
- No host Docker socket, home directory, or host `~/.pi` mounts.
- Resource limits: web 0.30 CPU/384 MB, worker 0.40 CPU/512 MB, agent
  0.60 CPU/640 MB, postgres 0.30 CPU/320 MB; agent concurrency 2, background
  LLM concurrency 1.
- Disk budget ≤ 3 GB until free space improves; pull prebuilt images; quotas,
  log rotation, LRU eviction.
- `no-new-privileges`, dropped capabilities, non-root users, read-only root
  filesystems where possible.
- One-shot migration service; healthchecks; structured logs.
- Scoped deploy/rollback scripts that touch only the `gitipiti` project.
- External uptime/error monitoring; no heavy observability stack on the host.
- Dedicated deploy user preferred; root is a temporary risk if used initially.

## Rationale

- A Compose project boundary plus resource limits prevents CPU/memory/disk
  contention and accidental changes to other services.
- Reusing host Postgres/Redis would couple schemas/upgrades and violate isolation.
- Binding a loopback port lets the existing nginx own TLS/80/443 without port
  conflicts.
- Pulling prebuilt images avoids disk/CPU spikes from builds on the shared host.
- The agent is the least-trusted component and gets the tightest limits/no
  credentials.

## Consequences

Positive:

- No changes to existing applications; predictable resource envelope.
- Clear ownership/cleanup (`docker compose -p gitipiti ...`).
- Reproducible local↔server topology.
- Safer agent blast radius.

Negative:

- Another PostgreSQL container consumes memory/disk; acceptable at this scale.
- Loopback port + nginx vhost adds one integration step.
- Tight limits may slow bulk processing; the UI is progressive and concurrency is
  configurable.
- Disk headroom is low; quotas and monitoring are mandatory.

## Alternatives considered

| Alternative | Why not chosen |
|---|---|
| Use host PostgreSQL/Redis | Couples projects, risks schema/permission conflicts, violates isolation. |
| Bind 80/443 with Caddy | Conflicts with existing nginx; would disrupt other sites. |
| Build images on the server | Disk/CPU pressure; slow; risks filling disk. |
| Kubernetes/PaaS | Overkill for one small app and a shared host. |
| Bare-metal processes | Weak isolation, dependency conflicts, harder rollback. |
| One container per project (agent) now | Stronger isolation but Docker socket/orchestration complexity; deferred to hardening. |

## Follow-ups

- Confirm domain/DNS and nginx TLS method.
- Confirm free loopback port and document it.
- Add a deploy user/SSH key and restrict sudo/docker scope.
- Implement deploy/rollback scripts and a disk/memory preflight check.
- Re-evaluate limits after the first week of real use.
