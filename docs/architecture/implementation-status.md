# Implementation Status

| Field | Value |
|---|---|
| Status | Stage 3 demo — implemented subset |
| Last updated | 2026-11-30 |
| Target architecture | [`spec.md`](../../spec.md), [ADRs](decisions/) |
| Setup | [`docs/development/setup.md`](../development/setup.md) |

This page records what is actually implemented, so the specification is not
mistaken for the current runtime. Update it at every stage.

---

## 1. Implemented in the Stage 3 demo

| Area | Implemented |
|---|---|
| Web | Next.js 16 App Router, React 19, TypeScript strict, Tailwind CSS 4 |
| Auth | Single-owner password with scrypt hash, signed HttpOnly JWT cookie, login rate limiting, page/API guards |
| Discovery | GitHub Trending daily HTML adapter, Search API fallback, metadata enrichment, upsert by GitHub numeric ID, discovery runs |
| Summaries | OpenCode Go + `mimo-v2.6-flash`; bilingual EN/FA sections (overview, problem, status, traction, stack, architecture, contribution); README/top-level paths; JSON validation and one repair attempt |
| Background | PostgreSQL `processing_tasks`, `FOR UPDATE SKIP LOCKED` worker, retries, blocked-provider state, resumable pending tasks, progressive UI polling, repository snapshot preparation |
| Repository activity | Worker-paginated GitHub issues/PRs into PostgreSQL (`issues`, `pull_requests`, `repository_sync`); counts, merged/closed timestamps, sync times; up to 500 items per type |
| Agent | Dedicated `agent` container with pinned Pi SDK; own config/session/workspace mounts; no DB or GitHub token; run-scoped LLM key; read-only code tools plus authenticated issue/PR data API; release/commit snapshot tools; no bash/edit/write/MCP/extensions; concurrency 2; abort endpoint and watchdog |
| Workspace | Shallow public clone, `git archive` snapshot without `.git`, size/quota checks, shared read-only workspace volume for the agent, worker-owned preparation, context version 3 |
| Chat | First-class `/chat` landing with searchable project switcher and `/chat/[id]` immersive conversation; project-scoped threads/messages; streaming SSE; latest-200 message loading; message language; path:line citations; per-project Pi session; follow-up memory; scroll anchoring and jump-to-latest; mobile composer |
| Rendering | Sanitized GitHub-flavored Markdown; language-labeled/highlighted/copyable LTR code blocks; responsive tables; bidi-isolated inline code and links; per-message direction; EN/FA typography |
| LLM settings | Owner-only masked key display, encrypted-at-rest API key (AES-256-GCM), validation, per-purpose models (`default`, discovery, agent), provider status, test connection, reset blocked tasks |
| UI | Dashboard, project detail, feedback (like/dislike), settings, mobile bottom navigation (Today/Chat/Settings), compact progress milestones, responsive cards, light/dark theme, EN/FA cookie locale with explicit `dir`, logical spacing classes |
| Persian typography | Self-hosted Persian face via `app/fonts.css`, `font-display: swap`, Arabic/Persian `unicode-range`, per-locale preload of 400/600/700, no faux synthesis, Persian heading tracking reset, system fallback |
| Ops | Docker Compose for web/worker/agent/postgres + runtime-init; resource limits; private network; loopback port; existing nginx vhost; Let's Encrypt TLS; health endpoints; structured worker/agent logs |
| Tests | 25 unit tests (Trending parser, crypto, password, summary schema, chat citation/prompt helpers, workspace tools incl. path traversal and internal data API preference, Markdown code/table rendering), HTTP smoke, smoke-chat, typecheck/build |

---

## 2. Deliberate demo shortcuts

These are known and must be replaced before v1.0.

| Area | Current | Target | Reason |
|---|---|---|---|
| Auth | Custom single-owner cookie/session | Better Auth, database sessions, optional GitHub OAuth | Faster demo; auth surface is small and replaceable |
| Schema/migrations | Idempotent SQL at startup (`lib/schema.ts`) | Drizzle schema + reviewed migrations | No migration drift yet; first schema is small |
| Queue | `processing_tasks` + `SKIP LOCKED` | pg-boss execution + durable task projection | Avoid extra dependency for the demo; current worker is resumable |
| Agent hardening | One agent container with workspace-bound custom tools and concurrency 2 | Per-project ephemeral sandboxes / gVisor for private or multi-user use | Current single-owner/public-repo scope; stronger isolation is a hardening step |
| Activity freshness | Sync during workspace preparation | Scheduled/incremental sync with cursors | Keep the demo within GitHub rate limits; expose sync time and re-prepare on demand |
| Discovery | Trending + Search fallback | Trending + Explore topics + snapshots + velocity | Explore parser and historical snapshots are not implemented |
| i18n | Cookie locale + dictionaries | next-intl routes/catalogs, full RTL test suite | Demo has explicit direction but not full locale routing |
| PWA | Icon/manifest metadata only | Serwist service worker, offline shell, update flow | Deferred to hardening stage |
| Summaries | README/metadata-based | Code map + selected source + issues/PRs + evidence | Code-grounded investigation now exists via chat; deterministic profile enrichment is next |
| Tests | 25 unit tests + HTTP smoke + smoke-chat | Integration (Testcontainers), Playwright E2E/visual/a11y, agent evals | Smoke-chat is real but not comprehensive |
| Deployment | Local images built on shared server | CI-built images in GHCR, pinned tags, SBOM | Build cache is temporary; move to CI next |

---

## 3. Verified behavior

| Check | Result |
|---|---|
| `pnpm typecheck` | Pass |
| `pnpm test` | 25 tests pass (8 files) |
| `pnpm build` | Pass (Next.js standalone) |
| Local HTTP smoke | Pass |
| Local chat UI | Pass: `/chat`, `/chat/[id]`, project switcher/search, desktop and 390 px mobile; no console/page errors or horizontal overflow |
| Deployed chat UI | Pass: `/chat` and `/chat/[id]` over HTTPS, desktop 1440 and mobile 390; no console/page errors, no horizontal overflow, Persian table retains RTL after reload |
| Local activity data | Pass: 38 open / 36 closed issues; 26 merged / 474 closed-unmerged PRs; internal API requires bearer token (401 without it) |
| Deployed activity data | Pass: 74 issues and 500 PRs synced for the demo project; `repository_sync` timestamps recorded; workspace `context_version=3` |
| Agent issue/PR answers | Pass locally and deployed: 38 open issues, 36 closed, 26 merged, 474 closed without merge; counts include sync time and render as a table |
| Scroll behavior | Pass locally: viewport preserved while scrolled up during streaming; Latest control returns to bottom instantly and remains available after the stream |
| Markdown rendering | Pass locally and deployed: highlighted Python block with language label and copy, GFM table, sanitized raw HTML; mobile two-column table fits 390 px |
| Message language persistence | Pass locally and deployed: Persian assistant message retains `dir="rtl"` after reload |
| Citation extraction | Pass: `path:line` followed by a colon produces a citation chip (e.g. `README.md:7`) |
| Deployed HTTPS smoke | Pass at v0.3.0: health, auth guard, bad password, login, discovery/summary, feedback, masked settings, chat workspace, streamed answer, citations, persistence |
| Client-disconnect persistence | Pass locally at Stage 2.1 |
| Agent isolation | Pass: agent container has no DB/GitHub token, private network only, read-only workspace mount, own session volume |
| Live summary batch | Pass at Stage 2: 12/12 projects `ready`, 7 bilingual sections each, `mimo-v2.6-flash` |
| Stored-key path | Pass at Stage 2: saved key used by the worker to regenerate a summary |
| RTL HTML | `/fa` cookie renders `lang="fa" dir="rtl"` |
| Server coexistence | Dedicated Compose project, private network, loopback port, no 80/443 bind; existing nginx/containers untouched |
| Resource limits | web 0.30 CPU/384 MB; worker 0.40/512 MB; agent 0.60 CPU/640 MB; postgres 0.30/320 MB |
| Disk | 7.2 GB free after v0.3.0 build and removal of the previous project image tags |

---

## 4. Next increments

1. Add scheduled/incremental activity sync and a visible refresh control.
2. Add Explore topic adapter and metric snapshots/velocity.
3. Add personalized ranking/contribution scoring.
4. Add Playwright E2E/visual/RTL tests and integration tests with a real
   PostgreSQL container.
5. Replace the demo queue with pg-boss or document why the current durable
   `processing_tasks` worker is retained; migrate schema to Drizzle.
6. Add PWA service worker/offline shell.
7. Move image builds to GitHub Actions/GHCR and prune the server build cache.
8. Add backups, monitoring/alerts, and a restore drill.
9. Harden the agent for private/multi-user use with per-project sandboxes.
