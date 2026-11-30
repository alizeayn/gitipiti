# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/) and the project uses
[Semantic Versioning](https://semver.org/).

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
