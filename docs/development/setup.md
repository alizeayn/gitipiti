# Development Setup

| Field | Value |
|---|---|
| Status | v0.7.0 Phase Zero demo; evolving |
| Related | [`AGENT.md`](../../AGENT.md), [`spec.md`](../../spec.md), [`deployment.md`](../operations/deployment.md) |

This document describes the currently implemented demo, not only the target
architecture. Current implementation gaps and product priorities are listed at
the end, in the [implementation status](../architecture/implementation-status.md),
and in the [product roadmap](../product/vision-and-roadmap.md).

---

## 1. Prerequisites

- Node.js 24
- pnpm 12
- PostgreSQL 16 or newer (local Docker or a user-space cluster)
- Network access to GitHub and OpenCode Go for live discovery/summaries

---

## 2. Install

```bash
pnpm install
cp .env.example .env.local
```

Fill `.env.local` with at least:

```text
APP_ENV=development
APP_URL=http://localhost:3000
NEXT_PUBLIC_APP_URL=http://localhost:3000
DATABASE_URL=postgres://gitipiti@localhost:55432/gitipiti
AUTH_SESSION_SECRET=<random 48+ bytes, base64>
AUTH_PASSWORD_HASH=<output of scripts/hash-password.ts>
OPENCODE_API_KEY=<OpenCode Go key>
GITHUB_TOKEN=<fine-grained read-only token>
LLM_CREDENTIAL_ENCRYPTION_KEY=<32 random bytes, base64>
LLM_DEFAULT_MODEL=mimo-v2.6-flash
LLM_DISCOVERY_MODEL=mimo-v2.6-flash
LLM_AGENT_MODEL=mimo-v2.6-flash
LLM_AGENT_THINKING_LEVEL=medium
AGENT_INTERNAL_URL=http://localhost:8081
AGENT_INTERNAL_TOKEN=<random internal token>
DATA_API_URL=http://localhost:3000
DISCOVERY_CANDIDATE_LIMIT=120
DISCOVERY_METADATA_CONCURRENCY=4
DISCOVERY_SUMMARY_BUDGET=20
DISCOVERY_MAX_PENDING_SUMMARIES=120
DISCOVERY_SEARCH_TOPICS=4
DISCOVERY_MIN_INTERVAL_SECONDS=20
DISCOVERY_METADATA_REFRESH_LIMIT=40
SUMMARY_CONCURRENCY=2
WORKSPACE_CONCURRENCY=2
SUMMARY_BACKFILL_BATCH=8
SUMMARY_BACKFILL_THRESHOLD=4
METADATA_BACKFILL_BATCH=40
```

The web app and the local agent share `AGENT_INTERNAL_TOKEN`. The agent uses
`DATA_API_URL` only to read synchronized issues/PRs through the authenticated
internal API; it never receives a database URL or GitHub token.

Generate the owner password hash:

```bash
pnpm tsx scripts/hash-password.ts 'a-long-demo-password'
```

Generate random secrets:

```bash
openssl rand -base64 48   # AUTH_SESSION_SECRET
openssl rand -base64 32   # LLM_CREDENTIAL_ENCRYPTION_KEY
```

`DEMO_OWNER_PASSWORD` is only needed for the smoke script; do not put it in the
server container environment.

---

## 3. Database

### Option A: local PostgreSQL cluster (no Docker)

```bash
PGDATA=/tmp/gitipiti-pgdata
/usr/lib/postgresql/16/bin/initdb -D "$PGDATA" -U gitipiti --auth=trust
/usr/lib/postgresql/16/bin/pg_ctl -D "$PGDATA" -o "-p 55432 -k /tmp" start
/usr/lib/postgresql/16/bin/createdb -h /tmp -p 55432 -U gitipiti gitipiti
```

### Option B: Docker

```bash
docker run -d --name gitipiti-dev-db \
  -e POSTGRES_USER=gitipiti \
  -e POSTGRES_PASSWORD=dev-only \
  -e POSTGRES_DB=gitipiti \
  -p 55432:5432 \
  postgres:18-alpine
```

The application creates the demo schema on first use. For production, this will
be replaced by reviewed Drizzle migrations.

---

## 4. Run

```bash
pnpm dev        # Next.js on http://localhost:3000
pnpm worker     # discovery, summary, workspace preparation, and activity-sync worker
pnpm agent      # isolated Pi Agent service on :8080 (or AGENT_PORT)
```

Open `/login` and use the password whose hash is in `AUTH_PASSWORD_HASH`.
Trigger discovery from the Today page or:

```bash
curl -X POST http://localhost:3000/api/discovery \
  -H 'Cookie: gitipiti_session=<session>'
```

The worker uses configurable summary and workspace concurrency (defaults are two
lanes each; `SUMMARY_CONCURRENCY` and `WORKSPACE_CONCURRENCY`) with
`mimo-v2.6-flash` and bilingual English/Persian summaries. The UI polls and
fills in summaries progressively.
Open `/chat` for the chat landing page, or `/chat/<project-id>` for a project
conversation. When a project chat is opened for the first time, the worker
prepares a shallow public clone, exports a sanitized source snapshot, and syncs
the repository's issues and pull requests into PostgreSQL. The agent uses
read-only workspace tools and the authenticated activity data API; it streams
its answer with path:line citations. Workspaces prepared before context version
4 are revalidated; those containing nested `.repos` caches are re-prepared.

---

## 5. Tests

```bash
pnpm typecheck
pnpm test
pnpm build
SMOKE_BASE_URL=http://localhost:3000 pnpm smoke
SMOKE_BASE_URL=http://localhost:3000 pnpm smoke:chat
SMOKE_BASE_URL=http://localhost:3000 pnpm smoke:discovery
```

The smoke test verifies health, auth guard, bad-password rejection, login,
discovery, summary availability, bilingual content, feedback, and masked
settings. `smoke:chat` verifies workspace preparation, streamed agent output,
path:line citations, and message persistence. `smoke:discovery` verifies async
discovery, source counts, project growth, and invalid manual URL rejection. All
require `DEMO_OWNER_PASSWORD`.

Unit tests cover:

- GitHub Trending HTML parsing and malformed rows;
- AES-256-GCM credential encryption/decryption, tamper detection, masking;
- owner password verification;
- bilingual summary schema validation;
- chat citation extraction and system-prompt rules;
- workspace tools, including path-traversal rejection and preference for the
  authenticated internal issue data API;
- Markdown rendering of language-labeled code, GFM tables, RTL direction, and
  raw-HTML sanitization;
- GitHub repository URL validation;
- discovery configuration clamping, topic rotation, and bounded concurrency;
- recommendation profile construction, balanced exploration, and dislike
  behavior.

Playwright E2E/visual tests and a formal agent evaluation harness are still to be
added.

---

## 6. Environment split for Compose

The server uses separate environment files to reduce secret exposure:

- `.env.app` — Compose interpolation only (Postgres credentials, port).
- `.env.web` — web/auth/LLM settings; no GitHub token.
- `.env.worker` — GitHub/LLM/DB settings; no auth password/session secret.
- `.env.postgres` is not used; Postgres receives only its own environment.

None of these files are committed. `.env.example` documents the keys.

---

## 7. Docker

```bash
docker compose --env-file .env.app build web worker agent
docker compose --env-file .env.app up -d postgres
docker compose --env-file .env.app up -d web worker agent
```

The `web` service binds `127.0.0.1:${WEB_PORT}:3000`; the host reverse proxy
provides TLS. Postgres, worker, and agent are not published. Resource limits are
defined in [`compose.yaml`](../../compose.yaml). The agent receives
`DATA_API_URL=http://web:3000` and must never receive `DATABASE_URL` or
`GITHUB_TOKEN`.

---

## 8. Current implementation deviations

These are deliberate demo shortcuts; the current product assessment and implementation-status document track their priority:

| Area | Demo | Target |
|---|---|---|
| Auth | Single-owner password, signed HttpOnly cookie, scrypt hash | Better Auth with DB sessions, optional GitHub OAuth |
| ORM/migrations | Raw SQL schema created idempotently at startup | Drizzle schema + reviewed migrations |
| Queue | `processing_tasks` + `FOR UPDATE SKIP LOCKED` worker | pg-boss execution + durable task projection |
| Discovery | Async Trending + Explore + rising/fresh/new/topic Search with bounded worker metadata concurrency and summary budget | Scheduled incremental sync with rate-limit governor and historical snapshots |
| Recommendations | Explainable feature scorer with explicit exploration | Optional learned ranker behind the same explanation contract |
| Pi Agent | Isolated container with read-only workspace tools and an authenticated activity data API | Per-project ephemeral sandboxes for private/multi-user use |
| Historical discovery | Per-run candidate/source observations; no historical star series yet | Dated snapshots and comparable velocity signals |
| i18n | Cookie-based EN/FA with explicit direction | next-intl routing, catalogs, full test suite |
| PWA | Standalone manifest, service-worker static/navigation fallback, safe areas; offline edge cases remain | Hardened install/update/offline flow and broader E2E coverage |
| Tests | 68 unit tests (18 files) plus HTTP/chat/discovery smoke scripts | Integration/E2E/visual/accessibility/agent evals |

Do not treat the demo shortcuts as the final architecture; the target remains
[`spec.md`](../../spec.md).
