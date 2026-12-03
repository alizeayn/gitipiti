# Deployment and Operations

| Field | Value |
|---|---|
| Status | Current v0.7.0 deployment notes plus proposed production target; verify before use |
| Stage | v0.7.0 Phase Zero baseline |
| Targets | Local development, shared test server, future production |
| Related | [`spec.md`](../../spec.md) §18; [architecture overview](../architecture/overview.md); ADR-0006 |

The test server is **shared with other applications**. Treat it as production for
someone else. The project must run in a dedicated, resource-limited Compose
environment and must never restart, reconfigure, or delete another project's
resources.

---

## 1. Environments

| Environment | Purpose | Notes |
|---|---|---|
| Local | Development and tests | Docker Compose with Postgres, web, worker, agent, optional Caddy. |
| Test/staging | Real deployment verification | Dedicated `gitipiti` Compose project on the shared host; existing nginx. |
| Production (later) | Personal daily use | Same topology; stricter secrets, backups, monitoring. |

---

## 2. Shared-host constraints observed at Stage 0

These are planning facts, not permanent guarantees. Re-check before deploying.

- 2 vCPU, ~3.7 GB RAM (~2.3 GB available at review time), 4 GB swap.
- ~38 GB root disk, ~7 GB free at review time (~81% used).
- Existing nginx on ports 80/443; existing PostgreSQL on `127.0.0.1:5432`,
  Redis on `127.0.0.1:6379`, and several unrelated containers/Compose projects.
- Docker 29 and Compose v5 installed.
- No Caddy is required; integrate with nginx.

Implications:

- Do not bind 80/443.
- Do not reuse the host PostgreSQL/Redis.
- Keep the project footprint ≤ 3 GB until free space improves.
- Pull prebuilt images; do not build large images on the host.
- Use tight CPU/memory/pids limits and log rotation.
- Agent concurrency 2; background LLM concurrency 1 on this host.
- Verify ports and disk before each deployment.

---

## 2.1 Current v0.7.0 deployment

The demo is deployed to the shared test server as a dedicated Compose project at
<https://gitipiti.alizeynali.ir>. nginx terminates TLS with a Let's Encrypt
certificate; the app binds `127.0.0.1:3100`. Replacing the hostname requires DNS,
a certificate, the nginx `server_name`/certificate paths, and the
`APP_URL`/`NEXT_PUBLIC_APP_URL` values — no application code change.

Environment files on the server:

- `.env.app` — Compose interpolation (Postgres credentials, port) only.
- `.env.web` — app/auth/LLM settings + internal agent URL/token; no GitHub token.
- `.env.worker` — GitHub/LLM/DB settings + workspace paths; no auth session/password hash.
- `.env.agent` — internal API token only. No DB, GitHub, or host credentials.

The agent also receives `DATA_API_URL=http://web:3000` from `compose.yaml` for
the authenticated, read-only issue/PR data API. It never receives
`DATABASE_URL` or `GITHUB_TOKEN`.

The demo images were built on the server for the first deployment. This is a
temporary exception to the "build in CI" rule; move to GHCR before the next
release and prune the build cache. The app binds `127.0.0.1:3100`; nginx owns
80/443 and terminates TLS.

The v0.7.0 deployment includes public repository previews, cursor-paginated discovery, manual/automatic summary policies with monthly budgets, reusable summary versions, cached/pruned source snapshots, parallel partial summaries, separate activity/workspace/summary lanes, an agent runtime cache, owner-scoped Saved/preferences, and explicit summary regeneration. It also includes a GitHub core-limit guard: metadata backfill and discovery fail/pause explicitly rather than issuing a request storm. The startup schema applies additive SQL changes for the current demo; it is not a versioned migration system. The first-class `/chat` routes synchronize bounded issue/PR records into PostgreSQL through the activity lane. The isolated `agent`
service and one-shot `runtime-init` service (which fixes ownership of the
workspace/session/agent volumes) remain. The agent has no database/GitHub/host
credentials; the worker prepares read-only repository snapshots into the shared
workspace volume, and the agent reads activity data only through the internal
authenticated API.

## 3. Isolation model

```text
/opt/gitipiti/                     # project directory, owner-only
├── compose.yaml                   # project-specific stack
├── .env                           # secrets, mode 600, never committed
├── data/                          # project volume (repos, workspaces, artifacts)
├── backups/                       # optional local staging, encrypted
└── deploy/                        # scripts, nginx snippet
```

Docker:

- `COMPOSE_PROJECT_NAME=gitipiti`.
- Dedicated bridge network; internal where possible.
- Dedicated named volumes (Postgres data, app data, agent sessions).
- No host Docker socket.
- Only `web` publishes a port, bound to `127.0.0.1` (for nginx).
- Postgres, worker, agent, migration, and backup have no published ports.
- Labels identify project ownership for safe cleanup.
- Resource limits on every service.

Suggested limits for the shared test server:

| Service | CPU | Memory | Pids | Notes |
|---|---|---|---|---|
| web | 0.30 | 384 MB | 128 | Next.js standalone. |
| worker | 0.40 | 512 MB | 256 | Background concurrency 2; LLM 1. |
| agent | 0.60 | 640 MB | 192 | Concurrency 1; no DB/GitHub creds; read-only workspace. |
| postgres | 0.30 | 320 MB | 128 | Small shared_buffers; project volume. |
| runtime-init | 0.10 | 64 MB | 32 | One-shot volume ownership. |
| migrate | 0.20 | 192 MB | 64 | One-shot. |
| backup | 0.20 | 192 MB | 64 | Profile; short-lived. |

Total long-running target: ≤ 1.9 GB RAM and ≤ 1.7 vCPU under normal load, leaving
headroom for existing services. Reduce limits if the host is under pressure. Do
not overcommit. The host had ~2.3 GB memory available at review time; these
limits are caps, but monitor actual usage.

Disk target: ≤ 3 GB for images + database + repositories + logs. Enforce
workspace quotas and prune old revisions. Alert at 80% host disk.

---

## 4. Compose services

```text
existing nginx :80/:443
  └── vhost -> 127.0.0.1:31xx -> web:3000

web        Next.js standalone (UI + API/BFF)
worker     Node worker (pg-boss)
agent      Isolated Pi Agent (internal only)
postgres   PostgreSQL 18 + project volume
migrate    one-shot Drizzle migrations
backup     scheduled encrypted pg_dump (profile)
```

Rules:

- Multi-stage Dockerfiles, non-root users, pinned base images/digests.
- `restart: unless-stopped` for long-running services.
- Healthchecks for web, worker, postgres, agent.
- `read_only: true` where possible; tmpfs for writable temp paths.
- `security_opt: [no-new-privileges:true]`, `cap_drop: [ALL]`.
- Docker log rotation (`max-size: 10m`, `max-file: 3`).
- `depends_on` with health conditions; worker waits for migrations and DB.
- No secrets baked into images; env files/secrets mounted read-only.
- Agent has no DB URL, GitHub token, SSH key, or host `~/.pi` mount.

A dedicated deployment user is preferred over root. If root is used initially,
document it as a temporary risk and migrate before production.

---

## 5. Nginx integration

The server already has nginx vhosts for other projects. Add one dedicated file,
for example `/etc/nginx/sites-available/gitipiti.conf`, symlink it into
`sites-enabled`, and test with `nginx -t` before reload.

Requirements:

- Canonical domain: `gitipiti.alizeynali.ir` (DNS A/AAAA record).
- TLS certificate via certbot webroot, renewed by the host's existing certbot
  timer.
- Proxy to `127.0.0.1:<project-port>`.
- WebSocket/SSE support (`proxy_http_version 1.1`, `Upgrade`, `Connection`).
- `proxy_buffering off` for SSE chat.
- Request body limit appropriate for chat/settings.
- Security headers (or set consistently in the app).
- Client max body size small; no file uploads in v1.
- Timeouts compatible with streaming chat and normal page loads.
- Access/error logs with rotation; do not log authorization headers.
- Do not edit or reload unrelated vhosts unnecessarily.

Rollback: remove the symlink, `nginx -t`, reload. Do not delete other sites.

---

## 6. CI/CD

### Pull requests

- Install with frozen lockfile.
- Format/lint/typecheck.
- Unit, integration (Testcontainers), contract tests.
- Build.
- Playwright E2E smoke (auth, discovery, project, chat with fake agent, mobile,
  settings).
- Migration check on a clean database.
- Docker build + Trivy scan.
- Secret scan and dependency review.

### Main/tags

- Build and push multi-arch images to GHCR with SBOM/provenance.
- Tag images with the release version and commit SHA.
- Create a GitHub Release with notes and source.
- Deploy by pulling the pinned image, running migrations, restarting only the
  `gitipiti` Compose project, and running a smoke test.
- Keep the previous image tag for rollback.
- Never build heavy images on the shared server.

### Secrets

- GitHub Environment secrets for deploy host/user/key and app secrets.
- Host `.env` mode 600, owned by the deploy user.
- Never print secrets in CI logs. Use masked variables.
- Rotate the deploy key and credentials on a schedule.

---

## 7. Migrations

- One-shot `migrate` service runs before web/worker.
- Forward-only; reviewed and tested on a copy.
- Destructive changes require a backup and a documented plan.
- The app refuses to start if the schema version is incompatible.
- Never run migrations manually against production without a recorded plan.

---

## 8. Backups and recovery

- Daily encrypted PostgreSQL dump to an offsite S3-compatible bucket.
- Retention: 14 daily, 8 weekly, 12 monthly (adjust to disk/cost).
- Encrypt with `age`/GPG; store the recipient key outside the server.
- `.env`/secrets backed up separately in a secret manager, not in Git.
- Repositories/workspaces are reproducible; exclude from backup.
- Test restore quarterly; document commands and expected time.
- Verify a restored database can serve the app and pass smoke tests.

On a shared host, a backup must not fill the local disk. Stream to offsite or
stage briefly with a size cap. Never run an unencrypted dump in a world-readable
location.

---

## 9. Health, monitoring, and alerts

- `/api/health`:
  - liveness: process up;
  - readiness: DB reachable, migrations current, queue reachable, disk below
    threshold, required config present, provider state known.
- `/metrics`: HTTP, queue depth, job failures/duration, GitHub rate limits, LLM
  tokens/cost, agent runs, cache hit rate, workspace disk.
- Structured JSON logs with request/job/run IDs; redact secrets.
- Error tracking (Sentry/GlitchTip) with release tags and PII scrubbing.
- External uptime check for the public URL.
- Alerts: 5xx, queue backlog, failed daily sync, backup failure, host disk > 80%,
  project disk > budget, provider blocked, token expiry, budget > 80%.
- Admin processing dashboard: tasks by state, errors, retries, provider health.

Do not add a heavy observability stack to the shared host by default. Prefer
external error/uptime services and lightweight metrics until the host has
capacity.

---

## 10. Deploy checklist

Before:

- [ ] CI green; release image pinned.
- [ ] `nginx -t` passes; port is free and loopback-bound.
- [ ] Disk/memory headroom checked.
- [ ] Database backup exists for destructive migrations.
- [ ] Secrets present and mode 600; no `.env` in Git.
- [ ] Migrations reviewed.
- [ ] No changes to other Compose projects.

During:

- [ ] `docker compose -p gitipiti pull`
- [ ] `docker compose -p gitipiti run --rm migrate`
- [ ] `docker compose -p gitipiti up -d`
- [ ] Healthchecks pass.
- [ ] Smoke test: login, daily list, project, chat (fake/real), locale switch,
      mobile viewport, settings.
- [ ] Logs checked for errors/secrets.

After:

- [ ] Monitor 5xx, queue, provider, disk for 30 minutes.
- [ ] Update the stage report with deployment evidence.
- [ ] Tag/release if the stage is a milestone.
- [ ] Record any host-specific caveat.

---

## 11. Rollback

- Keep the previous image tag and migration state.
- If the app fails: `docker compose -p gitipiti up -d` with the previous tag.
- If a migration is destructive, restore from backup; do not attempt a reverse
  migration unless explicitly designed.
- Remove only the project's nginx vhost if the app must be taken offline.
- Never stop/remove other projects' containers, networks, or volumes.

---

## 12. Runbooks to write before production

- Rotate GitHub token, auth secret, LLM credential encryption key, and LLM API
  key.
- Recover from a failed migration.
- Restore from backup.
- Clear a stuck agent run.
- Rebuild a corrupted workspace.
- Disable the trending adapter if GitHub changes its page.
- Respond to a suspected secret leak.
- Recover from a full disk on the shared host.
- Remove the project cleanly without affecting other applications.

---

## 13. Open deployment questions

1. Domain/subdomain and DNS control.
2. TLS method (existing certbot/wildcard).
3. Which loopback port is free and documented for the project.
4. Dedicated deploy user vs root initially.
5. Backup destination and encryption recipient.
6. External monitoring/error-tracking provider.
7. Whether the test server is also the intended production host or only staging.
