# Implementation Status

| Field | Value |
|---|---|
| Status | Stage 1 demo — partial |
| Last updated | 2026-11-30 |
| Target architecture | [`spec.md`](../../spec.md), [ADRs](decisions/) |
| Setup | [`docs/development/setup.md`](../development/setup.md) |

This page records what is actually implemented, so the specification is not
mistaken for the current runtime. Update it at every stage.

---

## 1. Implemented in the Stage 1 demo

| Area | Implemented |
|---|---|
| Web | Next.js 16 App Router, React 19, TypeScript strict, Tailwind CSS 4 |
| Auth | Single-owner password with scrypt hash, signed HttpOnly JWT cookie, login rate limiting, page/API guards |
| Discovery | GitHub Trending daily HTML adapter, Search API fallback, metadata enrichment, upsert by GitHub numeric ID, discovery runs |
| Summaries | OpenCode Go + `mimo-v2.6-flash`; bilingual EN/FA sections (overview, problem, status, traction, stack, architecture, contribution); README/top-level paths; JSON validation and one repair attempt |
| Background | PostgreSQL `processing_tasks`, `FOR UPDATE SKIP LOCKED` worker, retries, blocked-provider state, resumable pending tasks, progressive UI polling |
| LLM settings | Owner-only masked key display, encrypted-at-rest API key (AES-256-GCM), validation, per-purpose models (`default`, discovery, agent), provider status, test connection, reset blocked tasks |
| UI | Dashboard, project detail, feedback (like/dislike), settings, mobile bottom navigation, responsive cards, light/dark theme, EN/FA cookie locale with explicit `dir`, logical spacing classes |
| Persian typography | Self-hosted Persian face via `app/fonts.css`, `font-display: swap`, Arabic/Persian `unicode-range`, per-locale preload of 400/600/700, no faux synthesis, Persian heading tracking reset, Vazirmatn fallback. |
| Ops | Docker Compose for web/worker/postgres, resource limits, private network, loopback port, existing nginx vhost, Let's Encrypt TLS, health endpoint, structured worker logs, usage table |
| Tests | 10 unit tests (Trending parser, crypto, password, summary schema), HTTP smoke test (health, auth, discovery, summary, feedback, settings), typecheck/build |

---

## 2. Deliberate Stage 1 shortcuts

These are known and must be replaced before v1.0.

| Area | Current | Target | Reason |
|---|---|---|---|
| Auth | Custom single-owner cookie/session | Better Auth, database sessions, optional GitHub OAuth | Faster demo; auth surface is small and replaceable |
| Schema/migrations | Idempotent SQL at startup (`lib/schema.ts`) | Drizzle schema + reviewed migrations | No migration drift yet; first schema is small |
| Queue | `processing_tasks` + `SKIP LOCKED` | pg-boss execution + durable task projection | Avoid extra dependency for the demo; current worker is resumable |
| Pi Agent | Not wired | Isolated agent container, read-only tools, code-grounded chat | Next major feature; needs workspace/clone pipeline |
| Discovery | Trending + Search fallback | Trending + Explore topics + snapshots + velocity | Explore parser and historical snapshots are not implemented |
| i18n | Cookie locale + dictionaries | next-intl routes/catalogs, full RTL test suite | Demo has explicit direction but not full locale routing |
| PWA | Icon/manifest metadata only | Serwist service worker, offline shell, update flow | Deferred to hardening stage |
| Summaries | README/metadata-based | Code map + selected source + issues/PRs + evidence | Code-grounded analysis needs Pi/agent pipeline |
| Tests | Unit + HTTP smoke | Integration (Testcontainers), Playwright E2E/visual/a11y, agent evals | Time-boxed demo; smoke is real but not comprehensive |
| Deployment | Local images built on shared server | CI-built images in GHCR, pinned tags, SBOM | Build cache is temporary; move to CI next |

---

## 3. Verified behavior

| Check | Result |
|---|---|
| `pnpm typecheck` | Pass |
| `pnpm test` | 10 tests pass |
| `pnpm build` | Pass (Next.js standalone) |
| Local HTTP smoke | Pass |
| Deployed HTTPS smoke | Pass: health, auth guard, bad password, login, discovery (12 repos), bilingual summary, feedback, masked settings |
| Live summary batch | 12/12 projects `ready`, 7 bilingual sections each, `mimo-v2.6-flash`; 42,340 input + 21,774 output tokens |
| Stored-key path | Key saved via Settings, worker regenerated a summary successfully using the encrypted DB credential |
| Playwright screenshots | Desktop EN/FA, project, mobile EN/FA, mobile Settings; no console/page errors; no horizontal overflow at 390 px |
| RTL HTML | `/fa` cookie renders `lang="fa" dir="rtl"` |
| Server coexistence | Dedicated Compose project, private network, loopback port, no 80/443 bind; existing nginx/containers untouched |
| Resource limits | web 0.30 CPU/384 MB; worker 0.40/512 MB; postgres 0.30/320 MB; no agent container yet |
| Disk | Shared host ~6 GB free at last check after build; project budget ≤ 3 GB target; build cache needs pruning |

---

## 4. Next increments

1. Replace the demo queue with pg-boss or document why the current durable
   `processing_tasks` worker is retained.
2. Add Drizzle schema/migrations and remove startup DDL.
3. Add Explore topic adapter and metric snapshots/velocity.
4. Build the isolated Pi Agent container and code-grounded project chat.
5. Add Playwright E2E/visual/RTL tests and integration tests with a real
   PostgreSQL container.
6. Add PWA service worker/offline shell.
7. Move image builds to GitHub Actions/GHCR and prune the server build cache.
8. Add backups, monitoring/alerts, and a restore drill.
