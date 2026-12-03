# Architecture Overview

| Field | Value |
|---|---|
| Status | Implemented subset; target architecture for review |
| Stage | v0.7.0 Phase Zero baseline |
| Related | [`spec.md`](../../spec.md), [ADRs](decisions/), [implementation status](implementation-status.md), [background processing](background-processing.md), [LLM configuration](llm-configuration.md), [deployment](../operations/deployment.md) |

This document describes the intended system shape at a level that should remain
stable across implementation stages. Details of individual modules will be added
as they are built.

> **Current implementation:** the v0.7.0 demo implements a working subset
> (custom auth, raw SQL schema, priority task lanes, isolated Pi Agent,
> cached source snapshots, synchronized activity, asynchronous multi-source
> discovery, explainable recommendations, recent-first ordering, and parallel
> partial summaries). See
> [`implementation-status.md`](implementation-status.md) before assuming a
> component below is already running; the diagram shows the target shape, with
> the current queue and data API noted in the text.

---

## 1. Context

The current v0.7.0 implementation is a single-owner GitHub intelligence workbench with anonymous repository previews. The target is a public-read platform where anyone can browse published repository summaries and authenticated users receive private chat, personalization, and BYOK AI features. The system talks to GitHub for public data and the configured model provider for inference. It currently runs on a shared test server alongside unrelated applications, so isolation and resource discipline are part of the architecture. See ADR-0010 for the proposed public/private and contribution boundaries.

```mermaid
flowchart LR
    U[Owner<br/>desktop / mobile PWA] -->|HTTPS| N[Existing nginx<br/>or Caddy]
    N --> W[Web<br/>Next.js UI + API/BFF]
    W --> DB[(PostgreSQL)]
    W -->|SSE / internal HTTP| A[Agent service<br/>isolated Pi]
    W -->|enqueue| Q[(processing_tasks<br/>initial queue)]
    Q --> K[Worker<br/>discovery, sync, summaries]
    K --> DB
    K -->|GitHub API / Trending HTML| G[GitHub]
    K -->|LLM calls| L[OpenCode Go]
    K -->|read/write| F[(Project data volume)]
    A -->|read-only sanitized workspace| F
    A -->|authenticated activity data API| W
    A -->|LLM calls| L
    A -.->|no DB / no GitHub token| DB
```

The dotted line is a deliberate non-relationship. The agent is the least
trusted component and must not hold database, GitHub, SSH, or host credentials.

---

## 2. Architecture style

**Modular monolith + specialized workers.**

- One TypeScript monorepo, one PostgreSQL database, one deployment unit.
- The web app handles UI, auth, API/BFF, and streaming.
- The worker handles all long-running and scheduled work.
- The agent service runs the project-owned Pi runtime in a restricted container.
- PostgreSQL is the system of record. The current demo queue is
  `processing_tasks` with `FOR UPDATE SKIP LOCKED` and priority ordering;
  pg-boss remains the target.
- Discovery is a durable worker task, not a web request. GitHub metadata is
  fetched with bounded concurrency; summaries are budgeted and backfilled.
- Ranking is a pure, explainable feature score with an exploration quota; see
  [discovery and recommendations](discovery-and-recommendations.md).
- Source snapshots and activity sync are separate; cached mirrors and HEAD
  checks keep updates cheap. Summary profiles use parallel section groups; see
  [performance and freshness](performance-and-freshness.md).
- Filesystem storage holds repositories, sanitized workspaces, and code maps.
- No Redis in v1; no microservices; no Kubernetes.

This keeps operations simple while preserving clear boundaries and independent
resource controls for the expensive parts.

---

## 3. Components

### 3.1 Web (`apps/web`)

- Next.js App Router, React Server Components, route handlers.
- Authentication (Better Auth), session management, authorization.
- Server-rendered pages and streaming UI.
- REST API under `/api/v1` and internal service endpoints.
- Settings UI for LLM credentials, per-purpose models, provider health.
- Chat request orchestration and SSE proxy.
- PWA manifest and service-worker integration.
- No long-running LLM/GitHub work inside request handlers.

### 3.2 Worker (`apps/worker`)

- `pg-boss` consumers and schedulers.
- Discovery adapters: GitHub Trending, Explore topics, Search API.
- GitHub metadata/content sync with rate-limit governance and ETag cache.
- Repository workspace preparation (shallow clone, sanitized export, code map).
- Summary generation, translation, ranking, contribution scoring.
- Durable `processing_tasks` state transitions and recovery.
- Provider circuit breaker and LLM budget enforcement.
- Cleanup/retention jobs and backup triggers.
- Emits progress updates for the UI.

### 3.3 Agent (`apps/agent`)

- Dedicated container running a pinned `@earendil-works/pi-coding-agent`.
- Own `PI_CODING_AGENT_DIR`; never mounts host `~/.pi`.
- Per-project Pi session and read-only sanitized workspace.
- Read-only built-in tools (`read`, `grep`, `find`, `ls`) plus project-bound
  retrieval tools for issues/PRs/commits.
- No bash/edit/write/codemode/MCP/extensions.
- Streams events to the worker/web; never writes the application database.
- Uses the owner's `agent_chat` model (default MiMo V2.6 Flash) and thinking
  level (default medium).
- No GitHub token, database URL, SSH key, or host Docker socket.

### 3.4 PostgreSQL

- Canonical state: users, repositories, projects, snapshots, summaries, issues,
  PRs, chats, feedback, processing state, settings, usage, audit.
- `pg-boss` schema for jobs.
- Full-text search with Persian/Arabic normalization.
- Optional `pgvector` later; not required in v1.

### 3.5 Project data volume

- Git repositories (backend only; not exposed to the agent).
- Sanitized workspaces (agent read-only).
- Code maps and generated artifacts.
- Quotas, LRU eviction, and no credentials in workspace or git config.
- Reproducible from GitHub; excluded from backups.

### 3.6 Edge / reverse proxy

- The shared test server already runs nginx on 80/443. The project adds one
  dedicated vhost and binds its web container to a loopback port.
- A clean host may use Caddy instead; the app must not assume either.
- TLS, security headers, compression, request size limits, and timeouts live at
  the edge.

### 3.7 Settings and LLM configuration

- Current demo: owner-only UI/API. Target: user-scoped private settings; public
  summary reads do not require authentication or an LLM key.
- Encrypted per-user credential store (`llm_credentials`) with a master key outside the
  database.
- Per-purpose model rows (`llm_model_configs`): discovery summary, project
  profile, agent chat, translation, utility.
- Shared provider state (`llm_provider_state`) for healthy/degraded/blocked.
- Audit log for credential and model changes.
- Environment variables may bootstrap a self-hosted seeded account; never use
  them as an implicit fallback for another user's AI request.
- A user's key funds personal interactions. Shared summary generation requires
  separate opt-in and hard contribution limits.

See [`llm-configuration.md`](llm-configuration.md) and [ADR-0010](decisions/0010-public-browse-user-ownership-and-summary-contributions.md).

---

## 4. Trust boundaries

| Boundary | Trusted side | Untrusted/limited side | Controls |
|---|---|---|---|
| Browser ↔ web | Web | Browser input | Auth, CSRF, Zod validation, rate limits, CSP, output encoding. |
| Web/worker ↔ agent | App services | Agent container | Internal token, per-run scope, no DB/GitHub creds, read-only workspace, resource limits. |
| Worker ↔ GitHub | Worker | GitHub responses/content | Schema validation, ETag cache, rate limit, treat content as data. |
| Worker ↔ LLM | Worker | Model output | JSON schema validation, repair, prompts as untrusted data, cost limits. |
| Agent ↔ repository content | Agent | README/issues/code text | Explicit untrusted-content prompt, read-only tools, no shell, citations, output caps. |
| Project ↔ project | One project | Another project | Separate workspace, bound tools, session isolation, authorization checks. |
| Shared server | Host/other projects | Gitipiti Compose project | Dedicated network/volumes/ports, resource limits, no host socket, scoped scripts. |

The agent is not a security boundary for the host by itself. The container,
read-only mounts, dropped capabilities, and absence of credentials are the
boundary. If private repositories or multi-user access are added, move to
per-project ephemeral sandboxes (see ADR-0003).

---

## 5. Data flows

### 5.1 Daily discovery and progressive summaries

```mermaid
sequenceDiagram
    participant S as Scheduler
    participant W as Worker
    participant G as GitHub
    participant DB as PostgreSQL
    participant L as LLM
    participant U as UI

    S->>W: discovery.run
    W->>G: Trending / Explore / Search
    G-->>W: candidates
    W->>G: enrich metadata
    W->>DB: upsert repos, discovery events, snapshots
    W->>DB: create/update projects + processing tasks
    W-->>U: daily list available (status per project)
    loop bounded concurrency
        W->>DB: lease pending task
        W->>L: summarize section / translate
        L-->>W: structured output
        W->>DB: store section, mark task done
        W-->>U: progress / new summary
    end
```

Discovery and summarization are separate. The UI never waits for LLM work. A
provider outage pauses LLM tasks but leaves the list and completed work intact.

### 5.2 Project chat

```mermaid
sequenceDiagram
    participant U as Owner
    participant Web as Web
    participant DB as PostgreSQL
    participant WK as Worker
    participant A as Agent
    participant L as LLM

    U->>Web: send message
    Web->>DB: persist message + agent run
    Web->>WK: enqueue agent.run
    WK->>A: signed run request (project-scoped)
    A->>A: load Pi session + workspace
    loop read-only investigation
        A->>A: read/grep/find or retrieval tool
        A-->>WK: events
        WK-->>Web: SSE
        Web-->>U: tokens, tool activity, citations
    end
    A->>L: model calls (MiMo V2.6 Flash, medium)
    A-->>WK: final answer + citations + usage
    WK->>DB: persist assistant message, tool calls, usage
    Web-->>U: done
```

The agent may persist its Pi session files in its own volume, but PostgreSQL is
the canonical chat record. If a session is lost, it is rebuilt from the summary,
memory, and recent messages.

### 5.3 LLM settings change and resume

```mermaid
sequenceDiagram
    participant O as Owner (mobile/desktop)
    participant Web as Web
    participant DB as PostgreSQL
    participant P as OpenCode Go
    participant WK as Worker

    O->>Web: new API key
    Web->>P: validate credential (lightweight)
    alt valid
        P-->>Web: ok
        Web->>DB: encrypt + activate credential, audit
        Web->>DB: clear provider block
        Web->>WK: enqueue pending LLM tasks
        WK-->>O: progress resumes
    else invalid
        P-->>Web: 401
        Web-->>O: sanitized error; previous key stays active
    end
```

Completed summaries are never regenerated just because a key changed. Model
changes affect new work and cache keys for that purpose; old content remains
readable and labeled.

---

## 6. Durable processing model

Two layers:

1. **Execution:** `pg-boss` jobs with retries, priorities, scheduling, leasing,
   and dead-letter handling.
2. **Domain state:** `discovery_runs`, `discovery_events`,
   `repository_processing`, `processing_tasks`, and `processing_task_events`.
   These rows tell the UI and operators what is discovered, new, known, pending,
   running, ready, partial, failed, or blocked.

Task identity:
`(repository_id, revision, task_type, locale, purpose, prompt_version, model,
thinking_level, input_hash)`.
The unique key prevents duplicate work from repeated discovery or duplicate job
delivery.

Error classes: `auth_invalid`, `quota_exhausted`, `rate_limited`, `transient`,
`invalid_output`, `content_unsupported`, `canceled`.

Provider state is shared. Auth/quota/outage sets `blocked` and leaves tasks
pending. A valid key resumes them. Transient errors retry with backoff. Content
errors fail only that task.

See [`background-processing.md`](background-processing.md) for the state machine,
concurrency defaults, and recovery rules.

---

## 7. Repository storage

- Metadata-only by default.
- Shallow clone on demand; submodules and LFS smudge disabled.
- Sanitized `git archive` export for the agent (no `.git`, no credentials).
- PR/commit refs fetched on demand for specific investigations.
- Tree-sitter code map + ripgrep; no vector index in v1.
- Per-repo and total quotas; LRU eviction; skip huge repos with partial analysis.
- Backend clone and agent workspace are separate; the agent never sees a
  credentialed remote.

See [`spec.md`](../../spec.md) §10 and ADR-0002.

---

## 8. Deployment topology on the shared test server

```mermaid
flowchart TB
    Internet --> N[Existing nginx :80/:443]
    N -->|vhost + loopback upstream| WEB[web container<br/>127.0.0.1:31xx]
    subgraph Compose project gitipiti
        WEB
        WK[worker]
        AG[agent<br/>internal only]
        PG[(postgres<br/>project volume)]
        MIG[migrate one-shot]
        WEB --> PG
        WK --> PG
        WK --> AG
        MIG --> PG
    end
    WK --> GH[GitHub]
    WK --> OC[OpenCode Go]
    AG --> OC
```

Rules:

- Dedicated Compose project, network, volumes, and labels.
- No binding 80/443; no host Docker socket; no shared Postgres/Redis.
- Resource limits: web 0.30 CPU/384 MB, worker 0.40 CPU/512 MB, agent
  0.60 CPU/640 MB, postgres 0.30 CPU/320 MB; agent concurrency 2 on this host.
- Disk budget ≤ 3 GB until free space improves; pull prebuilt images; quotas and
  log rotation.
- Existing applications are not restarted or modified.

See [`deployment.md`](../operations/deployment.md) and ADR-0006.

---

## 9. Observability

- Structured JSON logs with request/job/run IDs and redaction.
- `/api/health` liveness + readiness (DB, migrations, queue, disk, config,
  provider state).
- `/metrics` for HTTP, queue, job duration/failures, GitHub rate limits, LLM
  tokens/cost, agent runs, cache hit rate, disk.
- Provider health panel in Settings.
- Admin processing dashboard: task counts by state, failures, retries, backlog.
- Alerts: 5xx, backlog, failed daily sync, backup failure, disk > 80%, provider
  blocked, token expiry, budget > 80%.
- Error tracking with PII/secret scrubbing.

---

## 10. Key architectural decisions

| Topic | Decision | ADR |
|---|---|---|
| Stack | Next.js + TypeScript domain packages + worker; no FastAPI v1. | 0001 |
| Data/storage | PostgreSQL + Drizzle + pg-boss; shallow clones + sanitized workspaces. | 0002 |
| Agent | Dedicated container, project-owned Pi, read-only tools, no host `~/.pi`. | 0003 |
| Auth/secrets | Better Auth; encrypted owner-managed LLM credentials. | 0004 |
| LLM/background | MiMo V2.6 Flash default, per-purpose config, durable resumable tasks. | 0005 |
| Shared server | Dedicated Compose project, resource limits, nginx integration. | 0006 |

Open questions and alternatives are tracked in [`spec.md`](../../spec.md) §23–24.
