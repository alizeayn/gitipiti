# Development Setup

| Field | Value |
|---|---|
| Status | Stage 1 demo; evolving |
| Related | [`AGENT.md`](../../AGENT.md), [`spec.md`](../../spec.md), [`deployment.md`](../operations/deployment.md) |

This document describes the currently implemented demo, not only the target
architecture. Known deviations from the long-term specification are listed at the
end and in the Stage 1 report.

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
```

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
pnpm worker     # background summary + workspace preparation worker
pnpm agent      # isolated Pi Agent service on :8080
```

Open `/login` and use the password whose hash is in `AUTH_PASSWORD_HASH`.
Trigger discovery from the Today page or:

```bash
curl -X POST http://localhost:3000/api/discovery \
  -H 'Cookie: gitipiti_session=<session>'
```

The worker processes one summary or workspace task at a time (`mimo-v2.6-flash`,
bilingual English/Persian). The UI polls and fills in summaries progressively.
When you open a project chat for the first time, the worker prepares a shallow
public clone and exports a sanitized source snapshot for the agent. The agent
uses only read-only workspace tools and streams its answer with path:line
citations.

---

## 5. Tests

```bash
pnpm typecheck
pnpm test
pnpm build
SMOKE_BASE_URL=http://localhost:3000 pnpm smoke
SMOKE_BASE_URL=http://localhost:3000 pnpm smoke:chat
```

The smoke test verifies health, auth guard, bad-password rejection, login,
discovery, summary availability, bilingual content, feedback, and masked
settings. `smoke:chat` verifies workspace preparation, streamed agent output,
path:line citations, and message persistence. Both require
`DEMO_OWNER_PASSWORD`.

Unit tests cover:

- GitHub Trending HTML parsing and malformed rows;
- AES-256-GCM credential encryption/decryption, tamper detection, masking;
- owner password verification;
- bilingual summary schema validation;
- chat citation extraction and system-prompt rules;
- workspace tools, including path-traversal rejection.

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
docker compose --env-file .env.app build web worker
docker compose --env-file .env.app up -d postgres
docker compose --env-file .env.app up -d web worker
```

The `web` service binds `127.0.0.1:${WEB_PORT}:3000`; the host reverse proxy
provides TLS. Postgres and worker are not published. Resource limits are defined
in [`compose.yaml`](../../compose.yaml).

---

## 8. Current implementation deviations

These are intentional for the Stage 1 demo and are tracked in the report:

| Area | Demo | Target |
|---|---|---|
| Auth | Single-owner password, signed HttpOnly cookie, scrypt hash | Better Auth with DB sessions, optional GitHub OAuth |
| ORM/migrations | Raw SQL schema created idempotently at startup | Drizzle schema + reviewed migrations |
| Queue | `processing_tasks` + `FOR UPDATE SKIP LOCKED` worker | pg-boss execution + durable task projection |
| Pi Agent | Not wired yet; summaries use README/metadata via OpenCode | Isolated Pi container with code-grounded chat |
| Discovery sources | GitHub Trending + Search fallback | Trending + Explore + Search with full snapshots |
| i18n | Cookie-based EN/FA with explicit direction | next-intl routing, catalogs, full test suite |
| PWA | Manifest/icon only | Serwist service worker, offline shell |
| Tests | Unit + HTTP smoke | Full integration/E2E/visual/agent evals |

Do not treat the demo shortcuts as the final architecture; the target remains
[`spec.md`](../../spec.md).
