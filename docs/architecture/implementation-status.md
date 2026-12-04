# Implementation Status

| Field | Value |
|---|---|
| Status | v0.8.0 — coherent mentor-style repository answers; deployed |
| Last updated | 2026-12-03 |
| Canonical deployment | <https://gitipiti.alizeynali.ir> |
| Target architecture | [`spec.md`](../../spec.md), [ADRs](decisions/) |
| Setup | [`docs/development/setup.md`](../development/setup.md) |

---

## 1. Implemented in v0.8.0

| Area | Implemented |
|---|---|
| Public access | Anonymous repository previews with discovery filters and sign-in prompts; previews never include summaries or private state |
| Pagination | Cursor-based public and authenticated feeds, 100-row page ceiling, first-page counts only, indexes for supported sorts; verified through 911 projects |
| Auth | Single-owner password/session with scrypt, signed HttpOnly cookie, rate limiting, page/API guards |
| Discovery | Asynchronous Trending + Explore + rising/fresh/new/topic Search; metadata concurrency/backfill; discovery events |
| Freshness | GitHub creation/update/push timestamps; Recent/Newest/For you sorting; removed/404 rows handled |
| Manual intake | Validated GitHub URL through the same worker pipeline |
| Summary policy | Manual/automatic modes, monthly task limit, explicit batch and single-project requests |
| Summary UX | Explicit no-summary empty state, header + empty-state Generate action, preflight key/provider/model/budget, Settings guidance |
| Login return | Safe same-origin `next` path returns anonymous users to the repository after sign-in |
| Summary reuse | Current-summary check and `summary_versions` lookup by revision/prompt/schema/input hash before any model call |
| Summary budget | Atomic monthly reservations, task-idempotent usage ledger, token usage join, blocked/resume behavior |
| Summaries | Three parallel bilingual groups, two workers, partial profiles, schema validation/retry |
| Recommendations | Explainable feature profile with explicit exploration interleave |
| Repository activity | Separate issue/PR metadata lane, bounded at 500 each; no discussion/review/contributor history yet |
| Agent | Persistent isolated Pi service, read-only workspace tools, authenticated activity API, project sessions, run-scoped key, runtime cache |
| Workspace | Cached mirror, depth-1 HEAD no-op checks, versioned snapshots (context v4), nested `.repos` exclusion, stale-snapshot pruning, quota estimates, atomic replacement |
| Chat | `/chat` landing, searchable switcher, immersive conversation, SSE, citations, scroll anchoring; deterministic intent/depth guidance; mentor-style synthesis; Sources group |
| Rendering | Sanitized GFM Markdown, LTR code blocks, responsive tables, bidi isolation, EN/FA |
| LLM settings | Encrypted owner key, validation, per-purpose models, provider status, retry/resume |
| UI | Neutral GitHub-inspired responsive interface; preview/login navigation for anonymous users; 320–430 px checked |
| Saved/PWA | Owner bookmarks; standalone manifest, service worker, iOS metadata, safe areas |
| Shared pool | Canonical shared summaries, immutable versions, model/owner attribution, explicit regeneration, no auto regeneration on push |
| Ops | Dedicated Compose stack, resource limits, loopback web, nginx/TLS, health, structured logs |
| Tests | 80 unit tests / 21 files, HTTP/chat/discovery smokes, typecheck/build |

---

## 2. Deliberate limits

| Area | Current | Target |
|---|---|---|
| Accounts | Custom single-owner cookie; owner-key scoping | Real user identities, Better Auth/DB sessions |
| Public summaries | Public visitors see previews only | Publish validated summaries with moderation/privacy policy |
| Summary funding | One owner key; monthly task cap | Multi-user BYOK, fair scheduler, task/token/spend caps |
| Schema | Idempotent startup SQL | Versioned migrations |
| Queue | `processing_tasks` priority lanes | pg-boss or documented durable queue |
| Discovery schedule | Owner-triggered | Scheduled hourly/daily runs |
| Profiles | Metadata/README/top-level paths; no claim citations | Evidence-linked claims |
| Agent containment | One container, project-scoped sessions | Per-user/per-project sandboxes |
| Activity | Bounded issue/PR metadata | Comments, reviews, diffs, contributors, releases |
| Rate limits | Basic core guard | ETag/cursor governor with reserved budgets |
| Tests | Unit + smoke | Testcontainers, Playwright/visual/a11y, agent evals |
| Deployment | Server builds | CI/GHCR images and SBOM |

---

## 3. Verified behavior

| Check | Result |
|---|---|
| `pnpm typecheck` | Pass |
| `pnpm test` | **80 tests / 21 files pass** |
| `pnpm build` | Pass (Next.js standalone) |
| Domain/TLS | `https://gitipiti.alizeynali.ir`; Let's Encrypt certificate valid to 2027-03-03; HTTP redirects to HTTPS |
| Public previews | Anonymous project page contains no generated summary text; same page authenticated contains it |
| Missing-summary UX | Header + empty-state Generate summary; no queued/preparing skeleton or hover copy |
| Summary preflight | Missing key/provider/model return setup guidance; exhausted budget returns `blocked` without queueing |
| Answer quality | Intent/depth logged for overview/foundational, architecture/advanced, implementation/advanced; basic, advanced, and negative-premise answers were coherent and cited |
| Agent tool stability | Search bounded to 10 s / 2,500 files / 500 KB; read/search/list honor aborts |
| Login return | Auth login with `next=/project/:id` redirects to that project; external/backslash paths are rejected |
| Pagination | Public cursor walk returned **911 unique projects in 10 requests**, proving the feed is no longer capped at 500 |
| Cache reuse | Current project regeneration returned `status: cached`; `llm_calls` count stayed **2680 → 2680** |
| Batch reuse | One current project through `/api/projects/summaries`: requested 1, cached 1, queued 0 |
| Summary budget | Local PostgreSQL checks: first reservation succeeds, same task is idempotent, second task is blocked at limit 1, usage reconciles |
| Auth API payload | 24 full project records: **175,310 → 54,985 bytes** after overview-only card projection |
| Public API payload | 24 previews, **15,515 bytes** |
| Server response times | Public API 13–51 ms; authenticated page API 28–72 ms; authenticated feed page 186–274 ms (loopback, after warm-up) |
| Compression | nginx gzip reduces public API 15,515→5,307 bytes and public HTML 93,670→15,188 bytes |
| External page latency | Server-side public home 0.21–0.59 s; WAN observations 1.6–4.5 s during review — remaining delay is network/TLS, not query work |
| Navigation cache | Client `staleTimes` dynamic 30 s / static 180 s so returning to a visited tab does not block on a fresh WAN request |
| T3 Code preparation | Old failure reproduced from dead `.repos/.../tsgo` symlink; rebuilt with context v4, `.repos/**` excluded, **241,004,608 bytes**, first ready in ~50 s; same-revision retry **431 ms** |
| App-store chat smoke | Workspace ready, streamed answer, 2 tools, first token 9.8 s, total 12.9 s, citations + persistence pass |
| T3 Code chat | 2 tools, first token 10.1 s, total 12.5 s, cited answer returned; conversation workflow works |
| Workspace pruning | Worker startup removed 4 stale snapshots; quota cleanup and immediate previous-snapshot removal added |
| Deployment | v0.8.0 web/worker/agent running; Postgres healthy |
| Release | v0.8.0 tag `971723b`; CI run `47363306669` and Release run `47363340531` succeeded |

---

## 4. Product gaps to prioritize

See [`docs/product/final-roadmap.md`](../product/final-roadmap.md). The immediate next work is real accounts/user-scoped keys, public-summary publication policy, deeper activity evidence, scheduled discovery, versioned migrations, and the committed E2E/agent-eval suite.
