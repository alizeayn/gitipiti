# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/) and the project uses
[Semantic Versioning](https://semver.org/).

## [0.8.0] — 2026-12-03

### Added

- Deterministic chat intent and answer-depth detection covering overview, architecture, implementation, issue, pull-request, contribution, and usage questions.
- Depth-aware mentor guidance: foundational answers define context, intermediate answers connect components, and advanced answers trace implementation and design reasoning.
- Intent/depth metadata is passed to the agent and recorded in run logs without exposing it in answers.

### Changed

- The repository agent now synthesizes a coherent explanation before writing, instead of presenting retrieved fragments as a sequence of file observations.
- Answers are instructed to open with a direct response, connect evidence into one narrative, distinguish verified facts from inference, and end with a clear conclusion.
- The final writing status now says “Synthesizing a coherent explanation.”
- Source references are grouped under a visible **Sources** label beneath each answer.

### Verification

- 79 unit tests / 21 files, typecheck, build, and deployed chat smoke.

## [0.7.2] — 2026-12-03

### Changed

- Repository pages without sections now show an explicit “No summary available yet” state instead of queued/preparing messaging and skeleton cards.
- “Generate summary” is now available in the repository header and the empty state.

### Added

- Summary requests preflight the API key, provider state, model, and monthly task budget before queueing; missing prerequisites link directly to Settings.
- Login supports a safe same-origin return path, so anonymous users return to the repository after signing in.
- Public repository previews route “Generate summary” and sign-in actions through the post-login return flow.

### Fixed

- Missing-summary repository pages no longer poll for summary updates before a request has been made.

## [0.7.1] — 2026-12-03

### Fixed

- Liking or disliking a card in the paginated feed no longer resets the loaded feed to the first page.
- Explicit single-project summary requests now outrank batch requests in the worker queue.
- Anonymous footer copy now distinguishes public previews from sign-in-only features.

## [0.7.0] — 2026-12-03

### Added

- Phase Zero foundations for the public/private platform model: unauthenticated repository previews, cursor-paginated discovery without the previous 500-row display cap, and a public preview endpoint that never exposes summaries or user state.
- User-controlled summary generation with manual/automatic modes, monthly task limits, atomic reservations, and a shared monthly usage ledger.
- Reusable summary cache keys based on the source revision, README/tree inputs, prompt/schema versions, and stable repository metadata; popularity counters intentionally do not invalidate reusable profiles.
- Explicit current-vs-outdated summary handling, batch "summarize missing" requests, and project-level "generate summary" actions.
- MIT license for the project's own source code and documentation.
- Canonical project domain `gitipiti.alizeynali.ir` with Let's Encrypt TLS.

### Changed

- The discovery feed now uses server-side cursor pagination and returns only the requested page instead of transferring up to 500 full project records.
- Public visitors see repository previews only; authentication is required for summaries, chats, saved items, keys, and AI usage.
- Summary tasks reuse valid shared versions before touching an LLM key, and concurrent identical requests are deduplicated by the task and version indexes.
- The agent workspace excludes nested `.repos` caches, prunes stale snapshots, and enforces a storage estimate before cloning.
- Workspace context version is now 4; existing snapshots are revalidated and nested-cache snapshots are rebuilt.

### Fixed

- Agent issue/PR tools now fail closed when the authenticated activity API is unavailable instead of treating files from the repository workspace as synchronized records.
- `pingdotgg/t3code` workspace preparation no longer fails on a dead `.repos/alchemy-effect/.vscode/tsrs-tsdk/tsgo` symlink; directory sizing no longer follows symlinks.
- Workspace preparation no longer exports hundreds of megabytes of nested repository checkouts or bypasses the total storage limit during concurrent preparation.

### Removed

- Release/commit agent tools until their data sources are wired and covered by tests.

## [0.6.0] — 2026-12-03

### Changed

- Reframed the visual system around GitHub-inspired neutral black/white surfaces with restrained blue focus states, compact controls, and consistent radii.
- Replaced the marketing-style Discover hero with a compact productivity header, inline collection metrics, a taste popover, and repositories starting near the top of the page.
- Redesigned repository cards as compact, text-first cards with no decorative avatar/status clutter.
- Added compact icon-only mobile bottom navigation with a clear active indicator.
- Replaced the plain language toggle with a compact globe menu designed for additional locales.
- Redesigned the chat header as a compact centered repository switcher and simplified the composer to an icon-only send action.
- Added reusable button/design primitives and a documented design-token layer.
- Added mobile viewport safeguards and fixed horizontal overflow at 320–430 px.
- Added owner-scoped Saved repositories with a floating four-item glass dock and
  a dedicated `/saved` collection.
- Added a shared repository/summary pool with summary version history and model
  attribution, plus explicit owner-funded summary regeneration; repository
  updates no longer automatically consume LLM tokens.
- Added a standalone PWA manifest, maskable/apple icons, service worker,
  viewport-fit/safe-area handling, and full-screen/standalone display behavior.

### Fixed

- Mobile Discover cards no longer force the viewport wider than the screen.
- Relative update labels and New badges no longer cause hydration mismatches.
- Toolbar layout on narrow screens no longer creates large blank areas or clipped search fields.
- Repeated source/status/exploration badges were removed from every repository card.

## [0.5.0] — 2026-12-02

### Added

- GitHub `created_at`/`updated_at` metadata persistence, metadata refresh cycles, and recent/new/discovered sort modes.
- A Recent-first Discover feed with relative update times and New badges; personalized ordering remains available.
- Two-lane worker scheduling: control (discovery/manual/workspace), activity sync, and configurable summary concurrency.
- Parallel summary section groups with partial quick-summary persistence while the full profile completes.
- Cached bare Git mirrors, versioned source snapshots, and GitHub HEAD checks for sub-second no-op update checks.
- Separate asynchronous activity synchronization so source snapshots become ready without waiting for issues/PRs/releases/commits.
- Manual “Check for updates” flow from the project chat with atomic snapshot replacement.
- Project workspace preparation duration/activity status and chat workspace revision invalidation.
- Agent model-runtime cache keyed by credential hash, bounded and TTL-limited; sessions remain isolated per project.
- Benchmark tooling (`pnpm bench`) and tests for sorting and discovery candidate selection.

### Changed

- Default Discover ordering is now Recently active; For you remains an explicit mode.
- Summary prompts generate 1–3 concise sentences per section in three parallel groups.
- Workspace preparation no longer fetches activity data or requires a context snapshot before chat readiness.
- Workspace tasks run in the control lane with higher priority; activity sync has its own lane.
- Discovery refreshes known current repositories and recent metadata in addition to unseen candidates.
- Summary status supports `partial` while the first section groups are available.

### Fixed

- New and recently updated repositories were buried by recommendation-only ordering.
- Discovery unseen-first selection starved known repositories of metadata refreshes.
- Workspace preparation serialized duplicate issue/PR fetching and could take minutes before source access.
- Stale chat sessions after a snapshot revision change now start a fresh project session.

## [0.4.0] — 2026-11-30

### Added

- Asynchronous discovery queue with a 120-candidate default (400 maximum),
  bounded metadata concurrency, rotating topic searches, source health, and
  incremental new-project intake across repeated runs.
- GitHub Explore adapter and topic-based Search adapters alongside Trending and
  the rising-repository Search fallback.
- Manual repository intake by URL. Public repositories are validated, queued in
  the worker, enriched, and analyzed through the same pipeline as automatic
  discoveries.
- Durable discovery events and progress, including new/known, deferred, and
  source-level counts.
- Explainable recommendation scores from language, topics, summary/description
  keywords, likes/dislikes, freshness, quality, and trend signal.
- Explicit exploration balancing so unfamiliar languages and topics remain in
  the feed, with an interleaved exploration slot and visible "Room to explore".
- Summary backpressure with a configurable per-run budget and a maximum pending
  summary backlog.
- Redesigned Discover experience: taste profile, discovery status, manual add
  dialog, source/language filters, progressive feed, match explanations, and
  load-more pagination.
- Redesigned project cards and project detail insight panel.
- Desktop chat sidebar with prepared repositories, settings, and a guided empty
  state with suggested prompts.
- `smoke:discovery` integration check for async discovery and manual URL
  validation.

### Changed

- Discovery is queued as a durable worker task instead of running inside the
  web request.
- Summary tasks are priority ordered; discovery and manual intake can preempt
  queued summaries.
- Summary task leases and GitHub request timeouts protect long workspace and
  discovery runs.
- The home feed is now recommendation-first rather than trending-rank-first.

### Fixed

- Feedback cannot be cleared when toggling a like/dislike off.
- Exhausted manual-discovery tasks could remain pending forever and block a
  retry.
- New-project counts now use the database insert result rather than a name-only
  heuristic, so renamed repositories are handled correctly.
- Workspace preparation is no longer constrained by the shorter summary lease.

## [0.3.0] — 2026-11-30

### Added

- First-class chat navigation: a Chat tab in the desktop header and three-tab
  mobile navigation, a `/chat` landing page with searchable project switching,
  and a dedicated immersive `/chat/[id]` conversation. Project pages now link
  into the same conversation instead of embedding a panel.
- Worker synchronization of repository issues and pull requests into PostgreSQL,
  including state, labels, authors, bodies, comment counts, merged/closed
  timestamps, and per-source sync times.
- Authenticated internal issue/PR data API for the isolated agent. Agent tools
  prefer synchronized data and fall back to the prepared `.gitipiti-context`
  snapshot only when the service is unavailable.
- Workspace context version 3, which re-prepares older workspaces once so the
  synced activity data and snapshots are present.
- Sanitized GitHub-flavored Markdown rendering with language-labeled,
  syntax-highlighted, copyable LTR code blocks; responsive tables; bidi-isolated
  inline code and links; per-message direction; and compact chat typography.
- Scroll anchoring that respects a reader scrolled up during streaming, plus a
  persistent jump-to-latest control.
- Tests for the internal data API preference and Markdown code/table/RTL
  rendering.

### Fixed

- Issue/PR answers relying on truncated or stale context; the agent now reports
  synchronized counts and individual issue/PR details.
- Message language being lost on chat reload, which broke Persian RTL direction.
- Chat history loading the oldest 200 messages instead of the latest 200.
- Two-column Markdown tables overflowing the mobile viewport.
- The jump-to-latest control disappearing after a stream ended and taking too
  long for long conversations.
- Stale workspaces with context version 2 being treated as ready when re-queued.
- Missing comment counts in live issue tool output.
- Path:line citations followed by a colon not being extracted for display.

## [0.2.1] — 2026-11-30

### Added

- Full-screen chat mode with a minimal, distraction-free layout and a composer
  toggle.
- Concise agent progress milestones (thinking, searching, inspecting,
  analyzing, preparing the response) streamed alongside the answer, with no raw
  tool logs or chain-of-thought.
- Issue, pull-request, release, and commit context tools for project chat.
- Repository context snapshots fetched by the worker and stored read-only in the
  workspace.
- Agent abort endpoint, partial-answer persistence, and final-answer persistence
  that survives client disconnects.
- Explicit per-turn answer-language directive and message-language detection.
- Agent concurrency increased to two on the shared host.

### Fixed

- Repeated 429/busy failures during long investigations.
- 5-minute runs appearing to hang without user-visible progress.
- Issue questions being refused because no issue/PR tools existed.
- English questions being answered in Persian because of prior session history.
- Lost answers when the browser disconnected before the stream completed.
- Mobile/full-screen composer layout and message direction fallback.

## [0.2.0] — 2026-11-30

### Added

- Dedicated isolated Pi Agent service with a pinned SDK, own config/session
  volumes, no database or GitHub credentials, and run-scoped model credentials.
- Worker-prepared repository snapshots (shallow clone + sanitized export) with
  size and quota checks, mounted read-only into the agent.
- Read-only workspace tools (`read_file`, `search_code`, `list_files`) confined
  to one project workspace; no shell, write, edit, MCP, or extensions.
- Project-scoped chat threads and messages with streaming SSE, path:line
  citations, message-language metadata, Pi session persistence, and follow-up
  memory.
- Project chat UI with workspace preparation, tool activity, stop/retry, mobile
  composer, and RTL-aware message rendering.
- Compose `agent` and `runtime-init` services, private agent networking, and
  read-only workspace/session separation.
- `smoke:chat` integration test for workspace preparation, streamed output,
  citations, and persistence.

## [0.1.3] — 2026-11-30

### Fixed

- Health endpoint now reports the package version in the standalone runtime.

## [0.1.2] — 2026-11-30

### Changed

- Aligned the package version with the release history.
- Simplified the Persian fallback stack.

## [0.1.1] — 2026-11-30

### Added

- Self-hosted Persian typography with `font-display: swap`, explicit weights, an
  Arabic/Persian `unicode-range`, per-locale preloading, no faux synthesis, and
  system fallback.
- Persian heading tracking reset and 1.9 prose line-height.

## [0.1.0] — 2026-11-30

### Added

- Single-owner authentication with scrypt password hashing, signed HttpOnly
  sessions, login rate limiting, and page/API guards.
- GitHub Trending daily discovery with a GitHub Search API fallback and
  metadata enrichment by durable GitHub repository ID.
- Bilingual (English/Persian) project profiles generated with OpenCode Go and
  MiMo V2.6 Flash, covering overview, problem, status/traction, stack,
  architecture, and contribution opportunities.
- Durable background summary tasks with retries, restart recovery, blocked
  provider state, progressive UI updates, and encrypted worker credentials.
- Owner-managed LLM settings: masked/encrypted API key, validation, test
  connection, and per-purpose model selection.
- Project feedback (like/dislike).
- Mobile-first dashboard, project detail, settings, light/dark themes, and
  explicit LTR/RTL handling.
- Docker Compose deployment with a private network, loopback-only web port,
  resource limits, shared-host isolation, and existing-nginx integration.
- Unit tests, an HTTP smoke test, a CI workflow, setup/operations docs, and an
  implementation-status document.

### Known limitations

- The isolated Pi Agent and code-grounded project chat are not implemented.
- Explore topics, star-velocity snapshots, personalized ranking, and
  contribution scoring are pending.
- The demo uses a custom auth adapter, startup SQL schema, and a `SKIP LOCKED`
  worker; these are documented shortcuts, not the final architecture.
- PWA offline support, full Playwright E2E/visual tests, agent evals, backups,
  monitoring, and CI-built images are pending.
