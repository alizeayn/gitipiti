# Implementation Status

| Field | Value |
|---|---|
| Status | Stage 4 demo — implemented subset and deployed |
| Last updated | 2026-11-30 |
| Target architecture | [`spec.md`](../../spec.md), [ADRs](decisions/) |
| Setup | [`docs/development/setup.md`](../development/setup.md) |

This page records what is actually implemented, so the specification is not
mistaken for the current runtime. Update it at every stage.

---

## 1. Implemented in the Stage 4 demo

| Area | Implemented |
|---|---|
| Web | Next.js 16 App Router, React 19, TypeScript strict, Tailwind CSS 4 |
| Auth | Single-owner password with scrypt hash, signed HttpOnly JWT cookie, login rate limiting, page/API guards |
| Discovery | Durable asynchronous discovery across GitHub Trending HTML, Explore HTML, rising-repository Search, and rotating topic Search; bounded metadata concurrency; unseen-candidate priority; discovery runs/events; candidate limit 120 default / 400 max |
| Manual intake | Validated public GitHub repository URL → discovery run → worker metadata → same summary/activity pipeline |
| Summaries | OpenCode Go + `mimo-v2.6-flash`; bilingual EN/FA sections; README/top-level paths; JSON validation and one repair attempt; per-run summary budget and pending-backlog backpressure |
| Background | PostgreSQL `processing_tasks` with `FOR UPDATE SKIP LOCKED`, priority ordering, retries, blocked-provider state, resumable pending tasks, progressive UI polling, workspace preparation |
| Recommendations | Explainable feature profile (language, topics, description/summary keywords, feedback), cosine affinity, freshness/quality/trend signals, exploration component, deterministic interleaved exploration slots, persisted score/reasons |
| Repository activity | Worker-paginated issues/PRs into PostgreSQL; counts, merged/closed timestamps, sync times; up to 500 items per type |
| Agent | Dedicated `agent` container with pinned Pi SDK; own mounts; no DB/GitHub token; run-scoped LLM key; read-only code tools + authenticated issue/PR data API; release/commit snapshot tools; no bash/edit/write/MCP/extensions; concurrency 2 |
| Workspace | Shallow public clone, `git archive` snapshot without `.git`, size/quota checks, shared read-only workspace volume, context version 3, 15-minute workspace lease, HTTP timeouts |
| Chat | `/chat` landing with searchable project switcher; `/chat/[id]` immersive conversation with desktop sidebar and guided empty state; project-scoped threads/messages; streaming SSE; latest-200 loading; language, citations, session memory, scroll anchoring, jump-to-latest, mobile composer |
| Rendering | Sanitized GFM Markdown; language-labeled/highlighted/copyable LTR code blocks; responsive tables; bidi-isolated inline code/links; per-message direction; EN/FA typography |
| Discover UI | Recommendation-first feed, taste card, discovery status, source/language filters, progressive 24-card pagination, match reasons, manual-add bottom sheet, redesigned project cards/detail |
| Navigation | Active-state Discover/Chat/Settings navigation; desktop chat sidebar; three-tab mobile bottom navigation |
| LLM settings | Masked owner key, encrypted-at-rest key, validation, per-purpose models, provider status, connection test, blocked-task resume |
| Persian typography | Self-hosted Persian face via `app/fonts.css`, `font-display: swap`, Arabic/Persian `unicode-range`, per-locale preload, Persian heading tracking reset, system fallback |
| Ops | Docker Compose web/worker/agent/postgres + runtime-init; resource limits; private network; loopback web port; existing nginx/TLS; health endpoints; structured logs |
| Tests | 47 unit tests (11 files): parsers, URL validation, config/concurrency, ranking/exploration, crypto, password, summaries, chat citations/prompts, workspace tools/data API, Markdown; HTTP smoke, chat smoke, discovery smoke, typecheck/build |

---

## 2. Deliberate demo shortcuts

These are known and must be replaced before v1.0.

| Area | Current | Target | Reason |
|---|---|---|---|
| Auth | Custom single-owner cookie/session | Better Auth, database sessions, optional GitHub OAuth | Small replaceable surface |
| Schema/migrations | Idempotent SQL at startup (`lib/schema.ts`) | Drizzle schema + reviewed migrations | First schema still small |
| Queue | `processing_tasks` + `SKIP LOCKED` | pg-boss execution + durable projection | No new dependency yet; current worker is resumable |
| Discovery scheduling | Owner-triggered async runs | Scheduled daily/hourly runs with a rate-limit governor | Avoid spending GitHub/LLM budget before the UX is reviewed |
| Recommendation model | Deterministic feature scorer | Optional learned ranker or embeddings behind the same explanations | Explainability and cost control first |
| Feedback signals | Explicit like/dislike only | Add save/hide/“show fewer like this” and optional low-weight behavioral signals | Privacy and scope |
| Activity freshness | Sync during workspace preparation | Scheduled/incremental sync with cursors | Keep the demo within GitHub rate limits |
| Star history | Current stars/stars-gained only | Daily star/forks snapshots and velocity | Needs scheduled collection |
| Agent hardening | One agent container with workspace-bound tools | Per-project ephemeral sandboxes / gVisor | Single-owner/public scope |
| i18n | Cookie locale + dictionaries | next-intl routes/catalogs, full RTL suite | Demo has explicit direction, not locale routing |
| PWA | Manifest/icon only | Serwist service worker/offline shell | Later hardening |
| Tests | 47 unit tests + HTTP/chat/discovery smoke | Testcontainers integration, committed Playwright/visual/a11y, agent evals | Smoke covers real runtime paths |
| Deployment | Local images built on shared server | CI-built GHCR images, pinned tags, SBOM | Temporary build exception |

---

## 3. Verified behavior

| Check | Result |
|---|---|
| `pnpm typecheck` | Pass |
| `pnpm test` | 47 tests pass (11 files) |
| `pnpm build` | Pass (Next.js standalone) |
| Local scale run | 80 candidates enriched in 42s; 160 candidates in 60s with metadata concurrency 4; collection reached 289 projects |
| Incremental discovery | Repeated runs selected unseen candidates first; second run added 24 new projects, scale run added 160 |
| Manual intake | Valid URL queued a manual run; worker fetched canonical metadata and queued summary; invalid URL rejected by smoke |
| Backpressure | Summary budget 0 produced 80/160 deferred projects; pending backlog can be backfilled by later runs |
| Recommendations | Like/dislike updates persisted and refreshed scores; profile reasons/matches visible; balanced ranking keeps unfamiliar TypeScript project in first four after six Python likes |
| Discovery config tests | Clamping, topic rotation, and bounded concurrency pass |
| Repository URL tests | GitHub URL/.git/query/trailing-slash acceptance and invalid-host/path rejection pass |
| Local Discover UI | 1440 and 390 px; no horizontal overflow; add-repository dialog, validation, notice, filters, pagination, taste card, discovery strip |
| Local project detail | Recommendation reasons, match pill, source chips, topic cap, mobile layout; no horizontal overflow |
| Local chat | Desktop sidebar + guided empty state with three suggestions; mobile sidebar hidden; no console errors/overflow |
| Local HTTP smoke | Pass |
| Local chat smoke | Pass |
| Local discovery smoke | Pass: invalid manual URL rejected; async run 24 candidates, 11 new, 4 queued; collection 289 → 300 |
| Deployed HTTPS smoke | Pass at v0.4.0: health, auth guard, wrong password, login, summary, feedback, masked settings |
| Deployed chat smoke | Pass at v0.4.0: workspace ready, streamed answer, citations, persistence |
| Deployed discovery smoke | Pass at v0.4.0: invalid manual URL rejected; 120 candidates, 120 new, 20 queued; collection 12 → 132 |
| Deployed manual intake | Pass: `octocat/Hello-World` queued, enriched, added as manual, summary queued |
| Deployed Discover UI | Pass at 1440/390: recommendation feed, taste card, discovery strip, filters, pagination; no console errors/overflow |
| Deployed project detail | Pass: match/reasons/source chips/topic cap; responsive |
| Deployed chat UI | Pass: desktop prepared-repository sidebar, mobile switcher, guided empty state; no console errors/overflow |
| RTL/dark | Pass locally and deployed: `dir="rtl"`, dark tokens, no horizontal overflow |
| Agent isolation | Pass at Stage 3; unchanged: no DB/GitHub token, private network, read-only workspace, own session volume |
| RTL HTML | `/fa` cookie renders `lang="fa" dir="rtl"` |
| Server coexistence | Dedicated Compose project, private network, loopback port, no 80/443 bind |
| Resource limits | web 0.30 CPU/384 MB; worker 0.40/512 MB; agent 0.60 CPU/640 MB; postgres 0.30/320 MB |
| Disk | 5.3 GB free after v0.4.0 images and removal of v0.3.0 tags |

---

## 4. Next increments

1. Schedule discovery and incremental activity sync with a rate-limit governor.
2. Add star/fork snapshots and velocity; integrate into ranking.
3. Add save/hide and “show fewer like this” feedback.
4. Add Testcontainers integration tests and committed Playwright E2E/visual/RTL/axe tests.
5. Evaluate a learned/embedding ranker behind the current explanation contract.
6. Replace the demo queue with pg-boss or record an ADR to keep the durable worker; migrate schema to Drizzle.
7. Add PWA offline support.
8. Move image builds to GitHub Actions/GHCR.
9. Add backups, monitoring/alerts, restore drill.
10. Harden the agent for private/multi-user use.
