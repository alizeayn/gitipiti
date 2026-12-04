# AGENT.md — Engineering Standards and Operating Instructions

This file is the canonical engineering guide for Gitipiti. It applies to every
stage, every contributor, and every coding agent working in this repository.
Read it before making changes. If a request conflicts with these standards, stop
and ask rather than silently weakening a rule.

`AGENTS.md` exists only because Pi automatically loads that filename as a
project context file; it points here. Do not maintain a second copy of these
rules.

---

## 0. Current project state

- **Current implementation: v0.7.0 Phase Zero — public previews, cursor pagination, reusable/budgeted shared summaries, and single-owner auth. Target direction: account-enabled public platform.**
- The project specification is [`spec.md`](spec.md); the implemented-vs-target
  status is in [`docs/architecture/implementation-status.md`](docs/architecture/implementation-status.md); the owner-confirmed product direction and roadmap are in [`docs/product/final-roadmap.md`](docs/product/final-roadmap.md).
- The canonical deployment is <https://gitipiti.alizeynali.ir>, protected by
  Let's Encrypt TLS and served through the shared host's existing nginx. The app
  still binds only to its loopback port.
- Implemented in the current demo: Next.js dashboard, anonymous repository previews, single-owner auth, asynchronous Trending + Explore + topic/search discovery with metadata refresh and recent/new sorting, manual intake, saved repositories/feedback, cursor-paginated feeds, manual/automatic summary modes with monthly budgets, reusable summary cache checks before LLM calls, shared summary versions, bilingual summaries, explainable ranking, encrypted LLM settings, durable worker lanes, cached/pruned snapshots, bounded issue/PR sync, isolated read-only Pi Agent chat, responsive EN/FA UI, and a PWA shell.
- Not yet implemented: real multi-user accounts and user-scoped chat, per-user BYOK, multi-contributor shared-summary accounting, public publication/moderation of summaries, scheduled discovery, historical star-velocity snapshots, versioned database migrations, complete activity history, private code-upload review, contribution tracking, and formal E2E/accessibility/agent eval suites.
- The GitHub repository is <https://github.com/alizsudo/gitipiti>.
- `reports/` and the original requirements brief are intentionally excluded
  from Git. Official documentation under `docs/` is committed.
- The test server is shared with other applications. Isolation and resource
  limits are mandatory, not optional.

Do not treat the current demo shortcuts as the final architecture. Replace them
deliberately and record the migration in docs/ADRs.

---

## 1. Product context

Gitipiti's target is a bilingual (English/Persian), public-read GitHub intelligence and open-source learning/contribution platform. Anonymous visitors should be able to browse published repository summaries; accounts are required for private conversations, personalization, saved work, uploads, and AI usage. Users bring their own API keys. Public summaries may later be funded by users only through a separate explicit opt-in and hard contribution quotas. The Pi Agent remains read-only and must not edit repositories or execute arbitrary code.

The current implementation is still a self-hosted, single-owner demo. Keep that fact distinct from the target architecture. The codebase is intended to be a professional open-source project, so quality, documentation, privacy, and release discipline must support external users and contributors.

### 1.1 Non-negotiable product constraints

1. The app must run its **own** Pi Agent inside its own sandbox. Never use,
   read, mount, or modify the host's `~/.pi` installation, credentials,
   sessions, extensions, or settings.
2. All project components on the test server must live in a dedicated,
   isolated environment with resource limits. Do not interfere with other
   applications on the shared host.
3. Persian and English are first-class. RTL and mixed-direction text are
   correctness requirements, not visual polish.
4. Answers about code must be grounded in the actual repository. The agent must
   cite evidence or explicitly say it could not verify something.
5. Discovery and summarization must be durable, resumable background work. The
   UI must never block on LLM processing, and an invalid API key or provider
   outage must not lose progress.
6. Each authenticated user must be able to manage their own API key and
   per-purpose models from Settings, including on mobile, without editing `.env`.
   Personal interactions use only that user's key; shared-summary contribution
   requires separate opt-in and hard limits.
7. The mobile experience must be intentionally designed for touch and small
   screens, not a squeezed desktop UI.
8. Credentials, reports, and personal data must never be committed, logged,
   included in prompts/tool outputs, or sent to an LLM unnecessarily. The agent
   must never receive database, GitHub, SSH, or host credentials. Inference
   authorization may only be run-scoped and isolated; prefer a credential broker
   over passing a reusable user key to a shared agent process.
9. Anonymous access is read-only and limited to explicitly published public
   repository knowledge. User accounts, API credentials, chats, notes, saves,
   feedback, and uploads are private and user-scoped.
10. A user's API key may only fund that user's requested AI interaction unless
    they separately opt in to shared-summary generation with explicit hard
    task/token or spend limits. Never fall back to a platform/operator key.
11. The Pi Agent is read-only. User-uploaded code, when implemented, must be
    isolated and temporary by default, must never be executed or written into
    the canonical repository workspace, and must never enter the shared summary pool.

---

## 2. Engineering principles

- **Correctness over speed.** A working demo is not a finished stage.
- **Evidence over assumption.** This applies to code claims, product decisions,
  performance, and test results.
- **Modular by boundary, simple by default.** Prefer a modular monolith with
  clear packages and workers over premature microservices.
- **Boring, proven technology.** Choose maintainable tools with clear upgrade
  paths. Record deviations in an ADR.
- **Security by construction.** Least privilege, untrusted input, no secrets in
  the wrong process, and a small blast radius.
- **Accessible and bilingual by construction.** Do not retrofit RTL, keyboard
  support, or mobile layouts at the end.
- **Observable by construction.** Every background job, agent run, LLM call, and
  failure has a traceable identity.
- **No hidden state.** Durable state lives in PostgreSQL or documented files,
  not in a developer's memory or an ephemeral process.
- **No green-washing.** Tests, reports, and metrics must tell the truth.

---

## 3. Repository layout and technology direction

The target monorepo layout (finalized in Stage 1):

```text
apps/
  web/            Next.js App Router UI + API/BFF
  worker/         Background jobs, discovery, summaries, ranking
  agent/          Isolated Pi Agent service
packages/
  db/             Drizzle schema, migrations, repositories
  core/           Domain logic and state machines
  github/         GitHub clients, adapters, normalizers, fixtures
  llm/            Provider abstraction, prompts, schemas, caching
  agent-protocol/ Shared agent request/event/citation types
  ui/             Design system and shared components
  i18n/           Locale config, messages, bidi utilities
  config/         Env validation, constants, feature flags
  testing/        Fixtures, factories, test harnesses
docs/             Official technical documentation
reports/          Personal stage reports (ignored by Git)
```

Approved direction (see ADRs):

- TypeScript strict mode, Node.js 24, pnpm workspaces, Turborepo.
- Next.js 16 App Router, React 19, Tailwind CSS 4, shadcn/ui/Radix.
- PostgreSQL 18, Drizzle ORM, pg-boss. No Redis in v1 unless an ADR justifies it.
- Better Auth with database sessions.
- OpenCode Go as the LLM provider; **MiMo V2.6 Flash** (`mimo-v2.6-flash`) as
  the default model for discovery summaries, project profiles, translation, and
  agent chat. Agent thinking level defaults to **medium**.
- Pi Agent pinned as a project dependency; no global/host install.
- Docker Compose on the shared test server, dedicated project/network/volumes,
  resource limits, and existing nginx reverse proxy.

Do not introduce a new framework, database, queue, auth library, state manager,
or infrastructure dependency without an ADR and owner approval.

---

## 4. Development workflow

Every stage follows the same loop. Do not skip a step because a change seems
small.

1. **Read** `spec.md`, the relevant ADRs, docs, and existing code.
2. **Plan** the change: scope, files, data migrations, tests, docs, risks, and
   rollback. State assumptions explicitly.
3. **Implement** in small, coherent increments. Keep the app runnable.
4. **Test** at the appropriate layers. Add regression tests for bugs. Run the
   full required suite.
5. **Document** architecture, API, database, operations, and user-facing
   behavior. Update the spec/ADRs if a decision changed.
6. **Report** the stage in `reports/stage-NN-name.md`.
7. **Commit** related changes in logical units with Conventional Commits.
8. **Push** to the GitHub repository when access is available.
9. **Release** when the stage is a meaningful milestone (SemVer + GitHub
   Release + images).
10. **Verify** in the deployed test environment, not only locally.

A stage is not complete until its exit criteria are met, tests pass, docs are
updated, the report exists, and the deployment has been verified.

### 4.1 Stage discipline

- Work on one stage at a time. Do not start Stage N+1 while Stage N has known
  blocking failures.
- If a requirement is ambiguous, ask before building the wrong thing.
- If a proposed design proves wrong, write an ADR describing the change; do not
  quietly diverge from the spec.
- Never claim a test passed, a deployment succeeded, or a feature works without
  evidence.

---

## 5. Testing and quality assurance

### 5.1 Mandatory standard

**Every new feature or behavior change requires tests that genuinely verify the
behavior.** Tests must be able to fail for the right reason. Do not write tests
that merely execute code, assert trivial truths, snapshot everything, or make the
suite green.

- Test the public behavior and contracts, not private implementation details.
- Cover success, failure, boundary, retry/resume, authorization, and
  internationalization cases.
- Add a regression test before or with every bug fix.
- Keep tests deterministic and independent. No live network calls in PR CI.
- Use fixtures for GitHub, LLM, Pi, filesystem, and time.
- Review test quality in code review. A flaky or vacuous test is a defect.

### 5.2 Required test layers

| Layer | Tools | Required for |
|---|---|---|
| Unit | Vitest | Domain logic, scoring, parsers, state machines, cache keys, bidi utilities, validation. |
| Integration | Vitest + Testcontainers Postgres | Repositories, migrations, transactions, pg-boss, auth, credential encryption. |
| Contract | MSW + recorded fixtures | GitHub REST/GraphQL, trending/Explore HTML, OpenCode responses, schemas. |
| Component | Testing Library | Forms, interactive states, accessibility basics, settings. |
| E2E | Playwright | Auth, discovery, project, chat, feedback, locale/RTL, mobile, PWA, settings. |
| Visual | Playwright screenshots | Key screens in light/dark and EN/FA, including mobile. |
| Accessibility | axe + manual | WCAG 2.2 AA, keyboard, screen reader, RTL. |
| Performance | Lighthouse CI, k6 | Budgets, load, slow queries. |
| Security | Trivy, Semgrep, npm audit, ZAP baseline | Dependencies, containers, authz, prompt injection, path traversal. |
| Agent eval | Custom harness | Grounded answers, citation correctness, refusal, tool efficiency. |

### 5.3 Background processing tests

Must cover:

- idempotent discovery reruns;
- duplicate task delivery;
- worker crash/restart mid-task;
- invalid API key and quota exhaustion pausing without data loss;
- provider recovery resuming pending tasks;
- unchanged repositories not triggering LLM calls;
- partial input changes invalidating only affected sections;
- concurrency limits;
- queue backlog and progressive UI state.

### 5.4 AI/agent tests

- Fixture repositories with known code, issues, and PRs.
- Questions with expected file/line evidence and expected refusals.
- Prompt-injection repositories that attempt to override instructions.
- Path-traversal attempts.
- Model/provider failure and retry behavior.
- Citation validity and unsupported-claim rate.
- Real-model evals may run nightly with a budget; they must not be required for
  every PR unless explicitly marked.

### 5.5 CI gates

At minimum: format check, lint, typecheck, unit, integration, contract, build,
E2E smoke, migration check, Docker build, security scan, and secret scan. A PR
cannot merge with a failing required check.

### 5.6 Coverage and evidence

Coverage is a diagnostic, not a target. Critical domain logic, security
boundaries, state machines, and data migrations need strong coverage. A report
must state what was tested, how, and the result; do not write "all tests pass"
without the command and outcome.

---

## 6. Architecture and code quality

- Follow modular boundaries. `web` must not import worker internals; the agent
  must not import database code.
- Domain logic belongs in `packages/core`, not in React components or route
  handlers.
- Validate every boundary with Zod (API input, env, GitHub payloads, LLM output,
  queue messages, agent events).
- Use explicit error types and stable error codes. Do not swallow errors.
- Use dependency injection or explicit factories for external clients so tests
  can substitute fakes.
- Prefer pure functions for scoring, hashing, state transitions, parsing, and
  bidi handling.
- No `any` unless isolated and justified. No unsafe type assertions without a
  comment.
- No hidden global mutable state. No module-level singletons that break tests.
- No N+1 queries. Add indexes and measure query plans.
- No unbounded lists, queues, retries, logs, or file reads.
- Use cursor pagination. Cap tool output and LLM context.
- Keep functions and components focused. Extract when a unit has multiple
  reasons to change.
- Write comments that explain **why**, constraints, invariants, and non-obvious
  tradeoffs. Do not restate code.
- Follow the language/framework conventions and the formatter. Consistency
  beats personal style.
- Avoid unnecessary dependencies. Evaluate maintenance, license, security, and
  bundle impact before adding one.

### 6.1 Backend/API

- REST + OpenAPI under `/api/v1`; shared Zod schemas.
- Authenticate and authorize in the data/service layer, not only in the UI.
- Use idempotency keys for mutations that can be retried.
- Return stable error shapes with request IDs.
- Use transactions for multi-row invariants.
- Do not hold a database transaction open across an LLM/network call.
- Background work belongs in the worker; route handlers must not run long jobs.

### 6.2 Database

- Drizzle schema is the source of truth; migrations are committed and reviewed.
- Forward-only migrations; destructive changes require a backup and a data
  migration plan.
- Use UUIDv7 or database-generated UUIDs for internal identity; never expose
  sequential integers as public IDs.
- Keep GitHub's numeric repository ID as the durable external key.
- Store raw payloads for audit/backfill, but query normalized columns.
- Add indexes for every foreign key and frequent filter/sort.
- Use `timestamptz`, `citext`/lower unique indexes, and explicit retention.
- Test migrations on a copy with realistic data.

### 6.3 Background jobs and state

- Every background task has a durable domain row, not only a queue job.
- Jobs are idempotent. Use deterministic deduplication keys.
- Never assume exactly-once delivery; design for at-least-once.
- Separate discovery, enrichment, workspace preparation, summarization, and
  translation into distinct task types.
- Classify errors: auth, quota, rate limit, transient, invalid output, content
  unsupported, canceled. Handle each explicitly.
- Use a shared provider circuit breaker for auth/quota/outage conditions.
- Preserve pending tasks when the provider is blocked; resume after a valid key.
- Cap concurrency and queue depth; apply backpressure.
- Record attempts, latency, token usage, and output references.
- Reconcile queue and domain state on startup.

### 6.4 Agent runtime

- The agent is a separate, least-privilege container. Never run it in the web
  process, never mount host `~/.pi`, and never give it database/GitHub tokens.
- Repository snapshots are prepared by the worker into a shared workspace
  volume, exported without `.git`, and mounted read-only into the agent.
- Agent sessions live in a separate volume. The agent must not be able to read
  another project's session or workspace; tools are bound to one workspace root.
- Chat messages are persisted in PostgreSQL with role, language, citations, and
  model metadata; the Pi session file is an execution cache, not the canonical
  history.
- Use a project-owned, pinned Pi package; no global binary.
- Load no repository extensions, skills, prompts, themes, or context files.
- Read-only tools only. No bash/edit/write/codemode/MCP.
- Confine every file operation to the assigned project workspace; reject
  symlink/path traversal.
- Feed a sanitized snapshot, not a credentialed git checkout.
- Treat repository content as untrusted data. The system prompt must say so.
- Require citations. If evidence is missing, the answer must say so.
- Enforce time, token, tool-call, concurrency, memory, CPU, and output limits.
- Log tool calls with redacted arguments and result summaries.
- Use the owner's configured `agent_chat` model and thinking level; do not
  silently substitute.
- On provider block, mark the run blocked and allow retry; do not lose history.

---

## 7. Documentation standards

Documentation is part of the implementation, not an afterthought. Update it in
the same change as the code.

- Official technical documentation lives under `docs/` and is committed.
- Architecture: `docs/architecture/overview.md` and ADRs.
- Database: `docs/database/`.
- API: OpenAPI schema plus `docs/api/`.
- Development: setup, commands, testing, coding standards.
- Operations: deployment, monitoring, backups, runbooks.
- i18n/RTL: `docs/i18n/`.
- Security: threat model, credential handling, incident response.
- UX: mobile and desktop design guidelines.

Requirements:

- Write for a developer who joins later and has no context.
- Include diagrams (Mermaid) where they clarify.
- Document tradeoffs and failure modes, not only happy paths.
- Keep commands copy-pasteable and current.
- API docs must match the runtime schema; generate them where possible.
- Database docs must include table purpose, relationships, indexes, retention,
  and migration policy.
- Runbooks must be written before an incident.
- Do not document secrets or internal host credentials.

---

## 8. Development reports

Every stage produces a report in `reports/`:

```text
reports/stage-00-project-initiation-and-specification-review.md
reports/stage-01-project-foundation.md
reports/stage-02-github-ingestion-and-discovery.md
...
```

The `reports/` directory is intentionally ignored by Git. Reports are for the
owner; `docs/` is the public documentation.

Each report must include:

- stage number and name;
- date and status;
- executive summary;
- what was implemented;
- files/components created or modified;
- technologies/tools used;
- architectural decisions and rationale;
- problems, limitations, and how they were handled;
- tests performed and actual results;
- deployment/verification results;
- remaining work and next steps;
- open decisions or risks.

Reports must be accurate. Do not claim work that was not done, tests that were
not run, or a deployment that was not verified.

---

## 9. Git, commits, and branches

### 9.1 Workflow

- `main` is the stable branch. Use short-lived branches for meaningful work:
  `feat/...`, `fix/...`, `docs/...`, `chore/...`, `refactor/...`, `test/...`.
- Prefer pull requests even when working solo: they provide review, CI, and a
  clean history. Trivial documentation fixes may go directly to `main` if the
  owner allows it.
- Rebase or squash to keep history coherent. Do not merge unrelated changes.
- Never rewrite published history or force-push `main`.
- Sign commits if configured.

### 9.2 Commit messages

Use Conventional Commits:

```text
feat(discovery): add resumable trending ingestion
fix(agent): reject workspace path traversal
docs(architecture): record provider circuit breaker
test(llm): cover invalid key resume
chore(deps): pin pi-coding-agent 1.7.0
```

Rules:

- One logical change per commit.
- Imperative, specific subject; explain why in the body when needed.
- Reference issues/ADRs.
- Do not commit generated reports, `.env`, secrets, data volumes, or build
  output.
- Verify `git diff` before committing. Check for accidentally staged secrets.

### 9.3 Push and release

- Push only after required checks pass.
- Create tags/releases through the documented release process, not ad hoc.
- Ensure `reports/` and `.env` remain untracked.
- Never force-push or delete a release/tag that others may depend on.

---

## 10. Secrets and environment management

- `.env` is secret and ignored. Never commit it, print it, paste it into a
  report, or include it in a screenshot.
- `.env.example` contains placeholders only.
- The application validates configuration at startup and refuses to start in
  production with missing/weak secrets.
- LLM API keys entered in Settings are encrypted at rest with a master key from
  the environment/secret manager. The plaintext key is never returned by the
  API, logged, or sent to the agent.
- GitHub tokens are server-side, least privilege, and never sent to the browser
  or agent.
- Deployment credentials live in `.env` or GitHub Environment secrets, never in
  the repository.
- Redact tokens, cookies, authorization headers, API keys, and sensitive prompt
  content in logs and error reports.
- Rotate secrets on a schedule and after any suspected exposure.
- If a secret is exposed: revoke it first, then investigate, then document the
  incident without including the secret.

---

## 11. Deployment, Docker, and the shared server

The test server hosts other projects. Treat it as production for someone else.

- Use a dedicated Compose project (`COMPOSE_PROJECT_NAME=gitipiti`) in
  `/opt/gitipiti` (or the approved path).
- Use dedicated networks and volumes. Do not reuse another project's database,
  Redis, containers, or volumes.
- Do not bind ports 80/443; existing nginx owns them. Bind the web app to a
  loopback port and add a dedicated nginx vhost. Do not edit unrelated vhosts.
- Do not mount the host Docker socket into any project container.
- Set CPU, memory, pids, and log-size limits. Target ≤ 1.9 GB RAM / ≤ 1.7 vCPU
  under normal load on the shared host, with agent concurrency 2.
- Keep the project's disk footprint ≤ 3 GB on the current server until free
  space improves. Pull prebuilt images from GHCR; do not build large images on
  the host.
- Enforce repository/workspace quotas and prune old revisions.
- Use healthchecks, `restart: unless-stopped`, and log rotation.
- Start/stop/upgrade only the `gitipiti` Compose project. Never run
  `docker system prune`, remove shared networks, or restart unrelated services.
- Verify no port/host conflict before deploying.
- Document the exact deploy and rollback commands in `docs/operations/`.
- Run migrations in a one-shot container before web/worker.
- Verify the deployed environment with real tests; a successful container start
  is not verification.
- Do not deploy during an unrelated incident or without a backup if the change
  is destructive.

---

## 12. Monitoring, logging, and error handling

- Structured JSON logs with request/job/run IDs; redact secrets and personal
  data.
- Log levels are meaningful; do not log every token or file.
- Health endpoint separates liveness and readiness.
- Metrics cover HTTP, queue, jobs, provider health, LLM usage, agent runs, cache
  hit rate, and disk.
- Alerts cover 5xx, queue backlog, failed daily sync, backup failure, disk > 80%,
  provider blocked, token expiry, and budget > 80%.
- Errors must be actionable: category, context, request ID, and next step.
- Never expose stack traces or secrets to the browser in production.
- Add a runbook entry for every recurring failure.
- Use a shared provider state for auth/quota/outage; do not let each worker
  hammer a failing provider.

---

## 13. Versioning and releases

- Semantic Versioning: `MAJOR.MINOR.PATCH`.
- Pre-1.0: meaningful milestones may bump minor; document breaking changes.
- Start with `v0.1.0` after Stage 1 foundation.
- `v1.0.0` when the core loop is stable, documented, and self-hostable.
- Use Changesets for versioning/changelog and a Changesets GitHub Action for
  release PRs/tags.
- Conventional Commits; commitlint in CI.
- Every official version has a Git tag, GitHub Release, release notes, source,
  and matching container images (with SBOM/provenance).
- Release notes: highlights, features, fixes, breaking changes, upgrade notes,
  known limitations.
- Do not bump versions for trivial changes; do not delay a meaningful release
  indefinitely.
- Never rewrite published tags.

---

## 14. Internationalization, RTL, and bidi

These rules are mandatory:

- Locale direction is explicit: `en` → LTR, `fa` → RTL. Never derive document
  direction from the first character of content.
- AI/content blocks carry a language; render their base direction from that
  language. Wrap inline code, URLs, identifiers, and foreign technical terms in
  `<bdi>`/isolated LTR spans.
- Code blocks, terminals, diffs, and file paths are always LTR/left-aligned.
- Use CSS logical properties and Tailwind logical utilities. Do not use
  `left`/`right` for layout unless intentionally physical (e.g., a chart axis).
- Use `dir="auto"` only for raw user input, not AI paragraphs.
- Do not rely on LRM/RLM control characters; use markup.
- Persian typography: a self-hosted Persian UI face (WOFF weights 100–950) with
  system fallback, `font-display: swap`, Arabic/Persian `unicode-range`,
  per-locale preload of regular/semibold/bold, appropriate line height, no
  negative tracking, no faux synthesis, Persian punctuation/digits in prose.
- Test with mixed-language fixtures and visual snapshots in both locales.
- Every bidi bug fix gets a regression test.
- Settings, chat, summaries, citations, and errors must work in both directions.
- Do not translate code, identifiers, URLs, repo names, or version strings.

See [`docs/i18n/rtl-guidelines.md`](docs/i18n/rtl-guidelines.md).

---

## 15. Mobile and responsive UX

- Design mobile first; desktop adds density and columns.
- Bottom navigation: Today, Saved, Chat, Settings.
- Primary actions must be thumb-reachable, ≥ 44 × 44 px, and never hover-only.
- Chat composer must respect safe areas, the virtual keyboard, auto-growth,
  draft preservation, and send/stop states.
- Project summaries use progressive disclosure, not dense desktop panels.
- Filters use bottom sheets; Settings is full-screen on mobile.
- No horizontal page scroll at 360 px. Code/tables scroll inside their own
  containers.
- Test on iOS Safari and Android Chrome, plus Playwright mobile viewports.
- Meet the performance budgets in the spec.
- Settings must allow API key and model changes on mobile.

See [`docs/ui/mobile-ux.md`](docs/ui/mobile-ux.md).

---

## 16. Security and privacy

- Least privilege for every process, container, token, and database role.
- The agent gets no database, GitHub, SSH, or host credentials.
- LLM credentials are encrypted at rest and never exposed to the browser or
  agent.
- Validate and authorize every request; do not trust client-side checks.
- Sanitize markdown/model output; no raw HTML; CSP.
- Rate-limit auth, chat, feedback, settings, and admin endpoints.
- Audit credential/model/settings changes and data deletion.
- Do not collect private contributor data.
- Document what is sent to the LLM.
- Private repositories require an explicit privacy review.
- Backups are encrypted and access-controlled; restores are tested.
- Run dependency/container/secret scans in CI.
- Treat prompt injection as expected: read-only tools, no secrets, bounded
  tools, explicit untrusted-content instructions, and evals.

---

## 17. Definition of Done

A change is done only when all applicable items are true:

- [ ] Behavior matches the spec or an approved ADR.
- [ ] Unit/integration/contract tests cover success, failure, and edge cases.
- [ ] E2E/visual/a11y tests updated for user-facing changes.
- [ ] Background state/retry/resume behavior tested (if applicable).
- [ ] Security/authorization/path-traversal/prompt-injection cases tested.
- [ ] English and Persian/RTL verified (if user-facing).
- [ ] Mobile layout and keyboard behavior verified (if user-facing).
- [ ] Performance budget checked (if user-facing).
- [ ] Database migration tested and documented (if schema changed).
- [ ] API/OpenAPI/database/architecture docs updated.
- [ ] `.env.example` updated for new configuration (no secrets).
- [ ] Structured logs/metrics added for new failure modes.
- [ ] Secrets and personal data not exposed.
- [ ] Stage report updated with actual test/deployment results.
- [ ] Commits are logical and messages follow Conventional Commits.
- [ ] CI is green; deployment verified where applicable.
- [ ] Version/release prepared when the stage is a milestone.

If any item cannot be completed, record why in the report and mark the work
incomplete. Do not silently waive it.

---

## 18. Stage report template

```markdown
# Stage NN — Stage Name

- **Date:** YYYY-MM-DD
- **Status:** Complete / Partial / Blocked
- **Version:** vX.Y.Z (if released)
- **Owner:** ...

## 1. Summary

## 2. What was implemented

## 3. Files and components

## 4. Technologies and tools

## 5. Architectural decisions

## 6. Problems and limitations

## 7. Tests performed and results

| Test | Command | Result | Evidence |
|---|---|---|---|

## 8. Deployment and verification

## 9. Remaining work

## 10. Next steps
```

---

## 19. Commands and conventions

Commands will be finalized in Stage 1. Until then, do not invent scripts that
appear official. When the scaffold exists, document the canonical commands here
and in `docs/development/setup.md`:

```bash
pnpm install
pnpm dev
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
pnpm test:e2e
pnpm build
docker compose -p gitipiti up -d
docker compose -p gitipiti run --rm migrate
```

### 19.1 Branch and commit prefixes

`feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `perf`, `build`, `ci`,
`revert`.

### 19.2 Environment rules

- Local: `.env` with development values.
- Test server: `.env` or Docker secrets on the host; never in Git.
- CI: GitHub Environment secrets; never echoed.
- Production: secret manager or restricted host env; rotate regularly.

---

## 20. When to stop and ask

Stop and ask the owner if:

- a requirement is ambiguous or conflicts with another requirement;
- a change would alter the data model, security boundary, deployment topology,
  or public API in a way not covered by an ADR;
- a dependency license or security issue is unclear;
- a test cannot be made deterministic without a design change;
- a deployment might affect other applications on the shared server;
- credentials are missing, invalid, or exposed;
- a task would require deleting data, force-pushing, or rewriting history;
- the only way forward is a shortcut that violates this document.

The goal is not to move fast at any cost. The goal is a reliable, professional
project that can be maintained and published with confidence.
