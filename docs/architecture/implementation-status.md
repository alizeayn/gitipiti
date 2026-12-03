# Implementation Status

| Field | Value |
|---|---|
| Status | Stage 6 demo — UI redesign, saved collections, PWA, and shared pool; released |
| Last updated | 2026-12-03 |
| Target architecture | [`spec.md`](../../spec.md), [ADRs](decisions/) |
| Setup | [`docs/development/setup.md`](../development/setup.md) |

---

## 1. Implemented in the v0.6.0 demo

| Area | Implemented |
|---|---|
| Web | Next.js 16 App Router, React 19, TypeScript strict, Tailwind CSS 4 |
| Auth | Single-owner password/session with scrypt, signed HttpOnly cookie, rate limiting, page/API guards |
| Discovery | Asynchronous Trending + Explore + rising/fresh/new/topic Search; metadata concurrency; current-source refresh; metadata backfill; bounded summary budget; discovery events |
| Freshness | GitHub `created_at`/`updated_at`/`pushed_at` plus `metadata_checked_at`; Recent/Newest/For you sorting; recent-first Discover default; removed/404 projects fall back safely |
| Manual intake | Validated GitHub URL through the same worker pipeline |
| Summaries | Three parallel bilingual section groups; two summary workers; partial quick profiles; README/tree fetch; summary backfill; schema validation and retry |
| Recommendations | Explainable feature profile, affinity/novelty/freshness/quality/trending, exploration interleave, persisted reasons and matches |
| Repository activity | Separate priority lane for issue/PR metadata and bodies; up to 500 of each per repository; sync timestamps. Discussion comments, review threads, contributors, releases, and commits are not yet wired into the data layer. |
| Agent | Persistent isolated Pi service; read-only workspace tools; authenticated activity API; project-scoped sessions; run-scoped key; bounded model-runtime cache; revision-based session invalidation |
| Workspace | Cached bare mirror; depth-1 fetch; GitHub HEAD no-op checks; versioned `source-<sha>` snapshots; atomic path update; two workspace lanes; source/activity separation; update-check UI |
| Chat | `/chat` landing, searchable switcher, immersive `/chat/[id]` with desktop sidebar and mobile layout; empty prompts; streaming SSE; citations; scroll anchoring; update check |
| Rendering | Sanitized GFM Markdown, highlighted LTR code blocks, responsive tables, bidi isolation, EN/FA direction |
| LLM settings | Encrypted owner key, validation, per-purpose models, provider status, retry/resume |
| UI | Neutral GitHub-inspired token system, compact Discover header, inline metrics, text-first repository cards, taste popover, project detail insight, RTL/dark; 320–430 px overflow checked |
| Saved | Owner-scoped bookmark collection, save/unsave API, `/saved` page, filled bookmark state on cards/detail, Saved desktop nav and floating mobile dock |
| PWA | Manifest (standalone/fullscreen, 192/512/maskable icons, shortcuts), service worker static/navigation fallback, iOS standalone metadata, safe-area/`viewport-fit=cover`, 100dvh chat |
| Shared pool | Canonical shared summaries, owner-scoped saved/feedback/LLM settings, `summary_versions` history, minimal model attribution, explicit update indicator and manual owner-funded regeneration; no auto regeneration on push |
| Tests | 57 unit tests (14 files), smoke scripts for HTTP/chat/discovery, typecheck/build; shared-pool regeneration manually verified during Stage 6 |
| Ops | Docker Compose web/worker/agent/postgres + runtime-init, resource limits, private network, loopback web, nginx/TLS, health endpoints, structured logs |

---

## 2. Deliberate shortcuts

| Area | Current | Target |
|---|---|---|
| Auth | Custom single-owner cookie | Better Auth with DB sessions |
| Schema | Idempotent startup SQL | Drizzle migrations |
| Queue | `processing_tasks` with priority lanes | pg-boss or documented durable queue |
| Discovery schedule | Owner-triggered async runs | Scheduled hourly/daily runs |
| Project profiles | Generated from metadata, README, and top-level paths without claim-level citations | Evidence-linked profile claims from verified repository/activity sources |
| Recommendation | Explainable feature scorer | Optional learned/embedding ranker behind same explanations |
| Agent containment | One agent container, project-scoped sessions | Per-project sandboxes for private/multi-user use |
| Activity consistency | Asynchronous eventual sync | Scheduled incremental cursor sync |
| Rate limits | Basic core-limit guard + throttle | Full rate-limit governor with ETag/cursor budget |
| Tests | 57 unit tests plus smoke scripts; CI runs typecheck, unit tests, and build | Testcontainers, committed Playwright/visual/a11y, agent evals |
| Deployment | Local server image builds | CI/GHCR images and SBOM |

---

## 3. Verified behavior

| Check | Result |
|---|---|
| `pnpm typecheck` | Pass |
| `pnpm test` | 57 tests / 14 files pass |
| `pnpm build` | Pass (Next.js standalone) |
| Repository ordering | `/api/projects?sort=recent` returned GitHub `pushed_at` order (latest first); `/api/projects?sort=new` uses GitHub creation time |
| Metadata | 583/598 projects have GitHub creation metadata; 598/598 metadata checks recorded; 404/451 repositories are checked rather than retried forever |
| Summary baseline | 102 calls, p50 42,375 ms, avg 43,487 ms before Stage 5 |
| Summary after | Stage 5: 665 group calls p50 16,669 ms; 219 tasks p50 19 s. Stage 6 preserves the pipeline while removing automatic regeneration. |
| Summary concurrency | 2 lanes; observed 7–18 s task completions for small repositories; backfill replenishes pending work |
| Workspace source | 1 MB first preparation 3.7–3.9 s; same-SHA/update check 0.9–2.1 s; 22 MB first download 32.6 s (network-bound) |
| Activity separation | 1 MB activity sync 1.4 s after source ready; source readiness no longer waits for issues/PRs |
| Agent runtime cache | Cold run 15.4 s; warm cached runtime 13.4 s; one session namespace per project |
| Local smoke | Health/auth/summary/feedback/settings pass |
| Chat smoke | Workspace, streamed answer, citations, persistence pass locally |
| Discovery smoke | Async run and invalid manual URL pass locally |
| Deployed discovery | 120 candidates, 104 new, 20 queued, 95 deferred in 33 s |
| Deployed smoke | Health/auth/summary/feedback/settings pass at v0.5.0 |
| Release | v0.6.0 tag, CI and Release workflow succeeded |
| Deployed chat | Passed at v0.5.0 (workspace ready, streamed answer, persistence) |
| GitHub rate limit | Core limit 5,000 exhausted during the large metadata backfill/discovery burst; added a rate guard, lower backfill defaults, and explicit retry/backoff behavior |
| Mobile layout | Discover/Saved/Project/Chat/Settings: no document overflow at 320, 360, 390, 430 px |
| UI | Compact header, inline metrics, text-first cards, taste popover, centered chat selector, icon-only send, floating 4-item dock; no console errors |
| PWA | `/manifest.webmanifest` standalone/fullscreen; apple meta; 192/512/maskable/apple icons return 200; service worker registered; `viewport-fit=cover` |
| Saved | API save/un-save and `/saved` UI pass; bookmarks owner-scoped |
| Shared pool | 806 summary versions (no duplicate version keys), existing summaries migrated; `summary_versions` model/owner/revision metadata present |
| Manual regeneration | API regenerated a shared summary with owner model/key; status partial→ready; `summaryOutdated` cleared; manual version recorded |
| Owner scoping | `owner_settings`, `owner_feedback`, `saved_projects` populated; new LLM calls carry `owner_key`; global app settings/feedback migrated |
| Discovery freshness | Recent API ordering verified; 598 projects, 583 with GitHub creation metadata; final 120-candidate run 33s |
| Server coexistence | Dedicated Compose project, no 80/443 bind, resource limits preserved |
| Disk | 1.8 GB free after v0.6.0 images and cache prune |

---

## 4. Product gaps to prioritize

See the [product assessment and roadmap](../product/vision-and-roadmap.md) for the rationale and full sequencing. The most consequential next work is evidence-backed profiles/citations, working and fresh activity retrieval, scheduled daily discovery, actionable contribution research, migration/test reliability, and accurate public-facing docs.

The earlier multi-user/OAuth, summary-history UI, larger-repository optimization, and per-project sandbox items remain optional or conditional. Multi-user hosting is not a prerequisite for an open-source self-hosted release.
