# Gitipiti Product Assessment, Vision, and Roadmap

| Field | Value |
|---|---|
| Status | Product assessment and proposed direction |
| Assessed baseline | v0.6.0 (`29f9fed`), plus agent safety fix `2b95028` and owner clarifications |
| Audience | Project owner and future open-source contributors |
| Scope | Product, codebase, architecture, AI, open-source readiness, and portfolio value |
| Related | [Final owner-confirmed roadmap](final-roadmap.md), [`spec.md`](../../spec.md), [`implementation-status.md`](../architecture/implementation-status.md), [architecture overview](../architecture/overview.md) |

This is a product review, not a claim that the proposed work is implemented. It distinguishes what exists in the v0.6.0 code, what the project has promised, and what is recommended next. The repository was inspected directly; `pnpm test` (57 tests), `pnpm typecheck`, and `pnpm build` passed during this review. The build and unit suite do not substitute for the missing repeatable E2E, integration, or agent-evaluation coverage described below.

## Executive assessment

Gitipiti has a real, functioning foundation: discovery adapters, a persistent repository catalog, owner feedback and saved items, bilingual summaries, an isolated read-only Pi Agent, synchronized issue/PR records, a durable PostgreSQL task loop, and a considered EN/FA responsive interface. The v0.6 release discipline and the clear refusal to let repository updates silently spend the owner's LLM budget are notable strengths.

But the present product is best described as **a polished personal repository-discovery and code-chat prototype**, not yet as an engineering-community intelligence or contribution companion. The gap is not primarily more UI or a more powerful model. It is the evidence and activity layer beneath the promise:

- The feed is a persistent catalog with manual discovery runs, not yet a scheduled daily slate with historical context.
- The profile generator reads repository metadata, a bounded README excerpt, and top-level paths. It does not inspect the code snapshot, issues, or PRs. The displayed "evidence" links to the repository/README rather than to claim-level support.
- The synced activity includes bounded issue and PR records, but not their discussions, reviews, review comments, diffs, contributors, or a historical event timeline.
- Release/commit research is not currently supported by the agent. This review found an untrusted filesystem fallback for activity records and removed it; issue/PR tools now fail closed unless the internal API responds. The unsupported release/commit tools were also removed from the agent until a trusted producer and contract exist.
- Contribution guidance is a generated profile paragraph, not a fresh, ranked, validated issue opportunity or a path into the user's first contribution.
- There is no durable learning notebook, contribution tracker, or explicit user skill/availability profile.

The product is coherent in intent but uneven in depth. Its strongest parts are infrastructure, UX, and the isolated code-reading seam. Its most consequential weakness is a mismatch between **"evidence-backed intelligence"** language and the evidence the product can currently retrieve and display. Fix that mismatch before expanding the AI surface.

### Product maturity snapshot

| Capability | v0.6.0 reality | Assessment |
|---|---|---|
| Repository discovery | Trending, Explore, Search, manual URL intake; asynchronous worker and explanations | Useful base; lacks automatic cadence, durable daily history, and long-term velocity |
| Repository orientation | Bilingual generated sections and metadata | Helpful first glance; thin source inputs and no claim-level citations |
| Engineering-team understanding | Issue/PR metadata and bodies for a bounded recent set | Early; discussions, review behavior, contributors, and history are absent or stale |
| Code investigation | Separate Pi service, read-only snapshot tools, file citations in chat | Strong architectural foundation; retrieval and citation verification remain basic |
| Contribution discovery | One generated section and generic feedback-based ranking | Not yet a contribution workflow |
| Personal learning/progress | Saved repositories, feedback, persistent project chat | No notes, learning plan, contribution record, or user capability profile |
| Bilingual/mobile product quality | EN/FA, RTL/bidi handling, compact UI, PWA shell | A genuine strength; continue automated accessibility/visual coverage |
| Reliability and operations | PostgreSQL task leases, resource limits, structured logs, release workflow | Good demo discipline; startup DDL, incomplete recovery coverage, and sparse ops visibility remain |
| Open-source readiness | Setup, contributing, security, architecture docs, CI and an MIT `LICENSE` now exist | Still needs data/privacy policy, account isolation, contribution governance, and broader automated tests before a hosted public release |

These are qualitative judgments from repository inspection, not user-study scores. No claims are made here about real-world recommendation accuracy or agent answer quality; there is no formal evaluation dataset yet.

## A. Current product and architecture assessment

### What is working well

1. **A coherent end-to-end base exists.** The app connects discovery, repository detail, Saved, and project chat rather than stopping at a mockup. Background processing, persistence, and progressive states make it usable as a real personal tool.
2. **The Pi Agent boundary is thoughtfully constrained.** It runs in its own service with a project-owned Pi dependency, a read-only workspace, narrowly defined tools, and no GitHub token or database credential. This is the right foundation for source investigation; do not weaken it by casually adding unrestricted shell, network, or generic MCP access.
3. **The data-cost policy is product-aligned.** Discovery and repository updates do not automatically regenerate a shared summary. Explicit, attributable regeneration is a valuable owner-control principle.
4. **Discovery ranking preserves exploration.** The heuristic explains its factors and deliberately interleaves unfamiliar projects instead of hard-filtering unfamiliar languages. Keep this as a product principle even if the scorer changes.
5. **The interface is materially more mature than the data product.** The neutral design system, RTL-aware rendering, mobile layout, and first-class chat surface are consistent and restrained. The 320–430 px checks and release work are evidence of deliberate craft.
6. **The codebase is operationally real.** Separate web, worker, agent, and Postgres containers; bounded work; health routes; CI; tagged releases; deployment isolation; and a local test suite go beyond a throwaway AI wrapper.

### Highest-impact gaps and risks

**1. Evidence is not yet a first-class product contract (highest priority).** `lib/summary.ts` explicitly limits profile input to metadata, README, and top-level paths. Its system prompt asks the model not to invent, but the result schema stores only localized strings. There is no per-claim source, revision, confidence, or observed-at field. The project page's evidence panel links to the repo and README, not to the evidence supporting a particular statement. `lib/chat.ts` extracts `path:line` strings from prose, but does not validate that the cited path/range exists in the current revision. A path citation is useful, but it is not proof by itself.

**Recommendation:** call the current profile an AI-assisted orientation until evidence is attached to claims. Add typed evidence references and revision-aware validation before adding more generated profile sections.

**2. The app does not yet explain how teams work.** `lib/repo-data.ts` syncs at most five pages (up to 500 records) of issues and pull requests when workspace preparation/activity is triggered. It stores issue/PR body and metadata, not issue comments, PR review threads, review decisions from a full timeline, or changed-file diffs. The sync has no scheduled freshness loop. Contributor lists and historical activity events are also absent. This cannot yet support robust answers about maintainer decisions, how reviews change a patch, response patterns, or how new contributors are welcomed.

**Recommendation:** add these data sources incrementally and on demand, starting with exact entities needed for a specific research question. Label coverage and sync time; do not imply that a capped recent sample is a complete project history.

**3. Contribution opportunity is promised but not implemented as a workflow.** The `contribution` summary is generated from the same thin input as other sections. The recommender (`lib/recommendations.ts`) uses a deterministic lexical feature profile, likes/dislikes, freshness, stars, trending provenance, and an exploration quota. It does not assess issue ownership, freshness, linked PRs, maintainer response, project onboarding friction, or user skills and available time. That is a valid discovery heuristic, but not a contribution-fit model.

**Recommendation:** separate repository-interest ranking from issue opportunity ranking. An opportunity must point to a current issue or an explicitly identified code/documentation area, explain the evidence and confidence, and be revalidated before the user acts.

**4. Activity tooling had a trust-boundary and capability mismatch.** Before this review, `agent/tools.ts` fell back to `.gitipiti-context` files inside the exported workspace when the internal activity API was unavailable; those files had no trusted application producer and the workspace includes upstream repository content. The fallback was removed: issue/PR tools now fail closed without API evidence, with a regression test covering repository-controlled content. The unbacked `list_releases` and `list_commits` tools were removed from the Pi tool set and system prompt. Release/commit research remains a roadmap item until `fetchRepoReleases`/`fetchRepoCommits` are wired to a trusted, tested data path. The agent architecture docs now describe the current fail-closed behavior.

**Recommendation:** keep release/commit tools unexposed until trusted producers, freshness metadata, and contract tests exist. Do not reintroduce a filesystem fallback for synced activity; preserve the fail-closed regression coverage.

**5. The daily product metaphor is ahead of the implementation.** `app/page.tsx` loads the existing project catalog. A user starts discovery explicitly; there is no scheduled daily discovery run or historical star snapshot series. The Discover page's Recent view sorts the accumulated catalog by push/update time, not by a date-bounded "today" collection. A one-time `stars_gained` signal is not a durable velocity history.

**Recommendation:** implement a dated discovery run and schedule before calling it a daily briefing. Keep manual refresh; show source health and last successful run.

**6. The current schema and ownership seams are single-owner demo seams.** `lib/schema.ts` maintains one large startup SQL string with `CREATE`, `ALTER`, data-copy, dedupe, and index operations. `lib/db.ts` runs it at runtime. There is no committed forward migration history. `currentOwnerKey()` currently returns an environment constant, while authentication encodes the literal `owner`; chat threads/messages are not owner-scoped. The schema's owner keys are useful future seams, but they do not make the application multi-user-ready.

**Recommendation:** use versioned migrations and test them against existing data before a public upgrade path. Keep the current deployment single-owner during the transition, but implement real user identity and service-layer authorization before any account-enabled public release. Scope repositories, threads, settings, credentials, uploads, and workspaces to the correct user or public plane.

**7. Agent session durability is incomplete.** PostgreSQL stores canonical messages, but Pi's session file is also used for follow-up context. The documented session-loss reconstruction from recent DB messages/summary is not implemented. Only the most recent 200 messages are loaded for display. This is acceptable for the first personal version if clearly bounded, but it should not be called a durable project memory system.

**8. Documentation has mixed target and shipped behavior.** The detailed spec's original roadmap still describes earlier stages as future work, so its aspirational acceptance criteria can read like current scope. This review corrected material drift in the setup, implementation-status, agent-chat, deployment, and i18n docs, and explicitly marked the initial spec roadmap as historical. Some architecture and operations content remains a target proposal alongside shipped behavior; verify operational facts before using it as a runbook. This is a maintainability issue, not a reason to discard the spec.

### Does the architecture support the vision?

**The runtime shape can support the target, but the current implementation cannot safely serve multiple accounts yet.** A modular monolith with web, worker, isolated agent, and PostgreSQL remains a sensible fit for public browsing, private account data, and shared summary tasks. The agent's no-repository-write/read-only policy is particularly appropriate. Real user identity, public/private query boundaries, user-scoped sessions/keys, and per-run workspace isolation must precede hosted accounts.

The actual repository is still a compact TypeScript app with `app/`, `components/`, `lib/`, `worker/`, and `agent/`, not the target `apps/` + `packages/` monorepo described in `AGENT.md`. Most data access/domain functions call raw SQL directly. That is manageable today, but the architecture diagrams and package boundaries are aspirational. Extract packages only when there are genuine ownership/reuse boundaries; do not migrate to a monorepo just to match a diagram.

The custom `processing_tasks` queue is a meaningful demo shortcut, but automatically replacing it with pg-boss is not itself a product milestone. First make its state transitions, retry behavior, observability, and migrations verifiable. Then decide via an ADR whether scheduling/retries justify pg-boss for this deployment. Avoid maintaining two competing sources of task truth.

## B. Recommended product vision and identity

### Vision

> **Gitipiti is a public, evidence-led guide to open-source projects and a private, account-based learning companion that helps people understand repositories and move toward thoughtful contributions.**

### Core identity

Not another popularity dashboard, GitHub client, or general coding chatbot. Gitipiti should be a **public Explore feed plus private research-to-contribution workbench** whose differentiator is the connection between:

1. **Discovery:** why this repository is worth attention.
2. **Orientation:** what it does and what the source actually shows.
3. **Engineering context:** how issues, pull requests, releases, code, and people connect over time.
4. **Participation:** what a newcomer can realistically do next, with current evidence.
5. **Learning:** what the user understood, investigated, and contributed, retained as their own private progress.

The agent is the investigative interface over this evidence base, not the product by itself. The UI should make it possible to move from a claim to its source, then from a repository or discussion to a concrete next step.

### A coherent user loop

`Browse publicly → Sign in to investigate → Understand code and community → Find a way in → Prepare and get feedback → Contribute on GitHub → Reflect and learn`

Anyone can browse published summaries without an account. Accounts gate personal or costly capabilities. Gitipiti helps users decide, prepare, and learn; GitHub remains where they communicate and submit work. Do not automate repository edits or GitHub posting.

### Product principles

- **Evidence before eloquence:** source and freshness are visible; inference is labeled.
- **A project is a living engineering community:** code, issues, decisions, reviews, releases, and onboarding matter together.
- **Useful diversity, not only popularity:** preserve explicit exploration and explain ranking.
- **Freshness is part of every answer:** say what is synced, when, and what is incomplete.
- **Help the user grow without pretending to know them:** let them describe skills/goals; make signals optional and inspectable.
- **Public knowledge, private people:** published repository summaries are shared; accounts, API keys, chats, notes, preferences, and uploads stay user-scoped.
- **BYOK and bounded spend:** personal AI uses the requesting user's key; shared generation uses a different, explicit opt-in and hard contribution caps.
- **Read-only by default:** the agent analyzes and recommends; no repository edits, shell execution, or unattended GitHub writes.
- **No hidden tracking or LLM spend:** public browse is free of AI calls; any future contribution spend is inspectable and stoppable.
- **Bilingual is a correctness contract:** EN/FA, RTL, citations, code, and mixed-direction content all work together.

## C. Module responsibilities and recommendations

| Module | Responsibility | Current state | Recommended next direction |
|---|---|---|---|
| Discovery | Find and explain repositories worth attention | Trending/Explore/Search/manual inputs; explicit Discover; heuristic ranking | Add scheduled dated runs, source health, history, star snapshots; preserve exploration and distinguish "new", "rising", "recently active", and "for you" |
| Repository dossier | Give a trustworthy first mental model | Seven bilingual generated sections from metadata/README/tree | Store facts separately from model prose; add citations, revision and freshness; expand evidence inputs only where the profile claims to cover them |
| Activity & community | Explain work, collaboration, and decisions | Bounded issue/PR sync; no discussion/review/contributor history | Incremental issue comments, PR review timeline and changed files, commits/releases, contributor aggregates, onboarding/governance docs; display coverage/caps |
| Contribution finder | Surface actionable ways to help | Generic generated contribution paragraph | Build a dedicated, current issue/area ranking with state/assignment/linked-PR checks, reasons, difficulty/uncertainty, relevant files and local start brief |
| Pi research companion | Ask code/activity questions and cite sources | Isolated Pi, read-only code tools, activity API, project session | Fix tool/data gaps; typed source citations and verifier; structured run/evidence persistence; session reconstruction and explicit saved notes |
| Personal learning space | Turn research into retained understanding and participation | Saved projects and chat only | Add private project notes, learning questions/decision records, contribution status and reflection; stay opt-in and lightweight |
| Search/history | Re-find useful work | Client-side filtering over a bounded project list; one thread per project | Add server-side search across repositories, summaries, issues/PRs, notes and chats; preserve permission boundaries and searchable evidence |
| Shared repository pool | Reuse public-repository facts without repeating work | Shared catalog/summary in the current single-owner deployment | Publish validated summary versions to the official platform pool; keep self-hosted instances independent initially and never mix private user context into shared content |
| Bilingual experience | Make the whole workflow usable in EN/FA | Strong UI foundation and explicit direction/bidi utilities | Add automated EN/FA screenshots, keyboard/axe checks, citation and entity rendering tests; do not treat localization as a final polish pass |
| Operations | Keep personal deployments dependable and affordable | Compose services, bounded workers, health checks, tags/releases | Migrations, retry/restart integration tests, backup/restore drill, worker backlog/age and sync health visibility, storage cleanup policy |

### Module interaction contract

- Discovery records a dated observation and candidate source; it does not decide that a project is a good contribution target.
- The dossier and chat consume the same canonical repository/evidence records and show revision/freshness.
- Activity sync is incremental and separately observable from source snapshot preparation.
- Opportunity ranking consumes current issues/PR relationships plus the user's opt-in interest/skill profile. It does not reuse repository popularity ranking as a proxy for accessibility.
- The agent retrieves evidence through scoped tools, then returns citations to those same records. UI links and agent answers should never have separate, contradictory freshness semantics.
- Notes, chat, saved state, API keys, uploads, and contribution progress are user-private even when public-repository facts and accepted summaries are shared.

## D. AI agent and intelligence layer

### Treat evidence as a product data model

Before adding more agent tools or prompts, define a small common evidence contract. Each source record should carry, as applicable:

- repository ID and immutable source identity (commit SHA, issue/PR number, release tag, or API cursor);
- source kind, canonical GitHub URL, observed/fetched timestamp, source `updated_at`, and sync completeness;
- revision for code evidence; path and exact start/end line for snippets;
- normalized entity relationships (issue ↔ linked PR ↔ changed files ↔ commits/release);
- evidence payload/summary under a bounded retention policy, not an uncontrolled mirror of every public conversation.

A citation returned to the user should be a typed reference, not a regular-expression match alone. The server should validate the entity exists and that code line ranges belong to the cited snapshot. If the evidence is an inference or based on a capped/stale sample, label that clearly. Persist run ID, model, tools/evidence consulted, and final answer metadata without storing secrets or unnecessary raw prompts.

### Agent capabilities to build in order

1. **Reliable research primitives:** code tree/read/search at a pinned revision; issue list/detail plus comments; PR detail plus review timeline, changed files, and linked issues; release/commit history. Every tool returns freshness and coverage metadata.
2. **Cross-entity investigation:** connect issue → PR → review → files/commit → release. Answer "what happened and why?" from the linked records, not from a pile of unrelated API snippets.
3. **Engineering explanations:** explain module boundaries, startup/data flows, test/CI practices, architecture decisions, and how a change moves through the project. Provide a compact evidence trail and uncertainty.
4. **Contribution research:** assess a candidate issue's present state, assignment, labels, linked work, discussion, likely affected files, relevant tests/docs, and onboarding prerequisites. Generate a user-reviewed brief: what to read, questions to ask, and a safe first investigation. Do not claim a task is beginner-friendly from a label alone.
5. **Learning companion:** explain unfamiliar concepts in context, compare a design with another repository, and let the user save a private note or learning question. Clearly distinguish project facts from general teaching.
6. **Read-only PR review mode:** inspect public PR diffs/review discussions and summarize design intent, review themes, unresolved concerns, and test evidence. This is analysis, not an endorsement or an automated review submission.

### Memory and context

- PostgreSQL remains canonical for user-visible conversation, notes, run metadata, and evidence references; the Pi session file is an acceleration cache.
- Rebuild a session after loss from a bounded recent transcript, project summary, explicit saved notes, and relevant evidence—not from an opaque stale session file alone.
- Keep project facts separate from user notes and from model-generated inferences. Give the user a way to inspect/delete personal notes and clear project chat.
- Retrieve on demand. Do not inject all issues, all chat history, or a whole repository into every run.
- Make freshness and access failure explicit: "last synced", "sample limited to the newest N", "not available".
- Keep the existing no-bash/no-write/no-secret/no-host-Pi policy. Any future local patch/draft workflow should be a separate, explicit, user-controlled capability with its own sandbox and review step.

### Evaluation before model expansion

Build a fixture suite before investing in more prompts: code questions with expected file/range; issue/PR follow-ups; linked review-history questions; stale/missing data; multilingual mixed-direction responses; malicious repository instructions; path traversal; unsupported-answer/refusal cases. Score citation resolution and claim support separately from prose preference. Track tool-call count/latency and cost. Run deterministic fixture tests in PR CI; budget any real-model eval separately and publish its method/results, not only a cherry-picked example.

## E. Open-source readiness

### Current strengths

- A working local setup guide, `.env.example`, Conventional Commit workflow, `CONTRIBUTING.md`, `SECURITY.md`, an MIT `LICENSE`, architecture/ADR docs, test commands, CI, and tagged release workflow exist.
- `pnpm test`, typecheck, and build are green in this review; 57 unit tests cover meaningful domain/security behavior.
- The repository explicitly excludes local environment files and reports from Git. The canonical demo is documented as `gitipiti.alizeynali.ir`; host secrets remain environment-only.

### Gaps before a credible public release

1. **License selected.** The owner chose MIT and [`LICENSE`](../../LICENSE) has been added using the repository GitHub handle as the copyright notice. Confirm whether that notice should use a legal name or organization before a formal public release. The license covers this project's code/documentation, not third-party GitHub content or user uploads.
2. **Separate source-code publication from hosted-user readiness.** The app is a single-owner demo with custom JWT auth, process-local login rate limits, a fixed owner identity, unscoped chat tables, and no multi-user authorization model. The security policy already warns against untrusted use. A public code release can be labeled experimental; a public hosted service needs a separate security review and real per-user isolation.
3. **Keep docs tied to shipped behavior.** This review corrected the Stage 5 setup label, stale test/source/PWA descriptions, and misleading agent fallback/tool claims. Continue publishing a clear "implemented / partial / planned" table rather than treating aspirational requirements as shipped.
4. **Make first-run reproducible without paid credentials.** Provide a seeded/demo mode or deterministic fixtures so contributors can explore the UI, tests, and agent behavior without first supplying a live LLM/GitHub token. Document which commands need network/credentials.
5. **Add maintainership basics.** Add issue and PR templates, a Code of Conduct, support expectations, and a security reporting contact/process the owner can actually monitor. State supported Node/pnpm versions, expected test evidence, and how to propose an ADR.
6. **Strengthen repeatable validation.** CI currently runs install, typecheck, Vitest, and build. Add integration tests for schema migrations and task recovery; API/contract fixtures; Playwright smoke for auth/discovery/project/chat/EN-FA/mobile; accessibility and basic visual checks. Run the existing smoke scripts in a controlled CI job where practical.
7. **Make data and privacy policy explicit.** Explain GitHub collection sources/limits, what is sent to each user's configured LLM provider, retention/deletion for uploads, public summary provenance, contribution-key accounting, and what is never collected. Keep public repository facts separate from private user chat, credentials, notes, and submitted code.
8. **Provide a supportable release path.** Document migration/rollback, backup/restore, supported deployment shape, known limits, and how to upgrade from the current demo schema. Keep a small, tested install path; public read access and account-scoped user features are now the target, while organization/team SaaS and platform-funded inference remain out of scope.

The source can be released before every product phase is complete, but an account-enabled public service needs real per-user isolation, BYOK boundaries, public/private API tests, and an explicit data policy. Keep shipped-versus-planned labels accurate; self-hosted single-user use remains supported as an initial deployment mode.

## F. Professional and portfolio value

Gitipiti already has strong portfolio ingredients: a real product problem, a nontrivial asynchronous pipeline, a restricted embedded agent, bilingual RTL UX, operational constraints, explicit cost policy, and documented architectural decisions. The risk is that breadth makes it look like a collection of AI features unless the work is organized around a demonstrable outcome.

For professional presentation, show one complete, honest vertical slice:

1. Discover a repository and show why it appeared.
2. Open a dossier with claims linked to real evidence and a visible revision/freshness boundary.
3. Ask a question about a maintainer decision or implementation; trace the answer to code and discussion records.
4. Find one genuinely actionable contribution opportunity and explain why it is still open and how to investigate it.
5. Save a private learning note or contribution outcome.

Pair a short demo with a concise architecture diagram, security/data-boundary explanation, a tradeoff/ADR, automated quality gates, and a small published agent-evaluation result. Report measured values and sample size. Do not market the project as an AI wrapper, do not claim model accuracy without evals, and do not display a demo backed by personal production data or exposed owner credentials.

For LinkedIn/portfolio, the strongest story is not "used Next.js and Pi"; it is **how evidence, freshness, cost, isolation, and learning were designed together for a contributor's workflow**, including what was deliberately deferred and what the evaluation showed.

## Earlier roadmap draft (superseded)

The phased sequence below predates the owner's public-browse, per-account BYOK, community-funded summary, and private code-review clarifications. It is retained for audit history only. The authoritative forward plan is [`final-roadmap.md`](final-roadmap.md).

### Phase 0 — Product contract and open-source baseline (essential)

**Why:** Reduce promise/implementation drift and make the project understandable to an outside contributor before adding scope.

- Confirm the short product promise and intended first-release audience.
- Decide the license; add it, Code of Conduct, issue/PR templates, and a usable security contact/process the owner can actually monitor.
- Introduce a versioned migration history (raw SQL is acceptable initially) and verify both a clean install and a data-preserving upgrade from the v0.6.0 demo schema.
- Keep README, setup, implementation status, security policy, deployment/i18n guidance, and ADR statuses reconciled with each release. This review corrected the most material v0.6.0 status and agent-data drift.
- Publish current capability labels: working, partial, planned, not supported.
- Add a fixture/demo dataset path and document credential/network requirements.
- Record baseline evaluation questions and success measures; keep telemetry off by default.

**Exit:** A clean clone can run unit tests/build and browse seeded sample data without secret credentials; clean-install and v0.6.0 upgrade paths are verified; docs no longer imply unsupported capability; license and community basics are present.

### Phase 1 — Evidence and data correctness (essential; dependency for profiles, agent, and contribution work)

**Why:** The product's differentiator depends on trustworthy explanations.

- Define a typed evidence/source model, revision and freshness semantics, completeness flags, and retention boundaries.
- Update profile generation to consume verified sources selectively and return evidence references; validate citations before display.
- Add release/commit research only after trusted producers and internal read endpoints are covered by contract tests; the unsupported tools are currently not exposed.
- Make issue/PR sync state, caps, partial failures, and source timestamps visible to both UI and agent.
- Build fixture tests for corrupted/missing/stale evidence, citation resolution, and EN/FA content.
- Correct documentation about current agent context and tool availability.

**Exit:** Every factual profile claim is either linked to source evidence or labeled as inference/limited; every exposed tool has a tested data producer; the agent can say when evidence is stale or incomplete.

### Phase 2 — Reliable daily discovery and repository orientation (essential)

**Why:** Deliver the regular use loop stated in the vision.

- Add a timezone-aware scheduled discovery run with idempotent daily identity and visible source/degraded status; retain explicit manual refresh.
- Store dated observations for candidates and star/fork signals; derive velocity only from comparable observations, not a single scrape.
- Turn Today into a true daily slate while keeping Recent, New, and For-you as distinct catalog views.
- Add server-side project search and useful empty/error/loading states; avoid polling all projects every few seconds when only one run is active.
- Keep initial profile facts cheap and deterministic; queue deeper analysis only when needed and preserve the explicit owner-funded regeneration rule.
- Add schedule/duplicate-run/restart tests and a GitHub API budget/reservation guard.

**Exit:** A daily list appears without a manual action, remains useful under source/provider failure, explains source and freshness, and does not silently reprocess unchanged projects or spend on existing summaries.

### Phase 3 — Engineering activity and community understanding (essential for the core distinction)

**Why:** Make "how this project is built and maintained" concrete rather than a description of its README.

- Add incremental cursors/ETags for issues and PRs; include selected discussion comments, PR review events/comments, changed files, and linked issue/commit relations.
- Add releases and commit history to the canonical evidence layer, then contributor aggregates and onboarding signals (CONTRIBUTING, tests/CI, governance, license).
- Provide an activity timeline and a small set of useful views: recent decisions, active work, review themes, release changes, community entry points.
- Measure freshness, pagination limits, and API cost; provide on-demand deep fetch for an individual issue/PR.
- Avoid ranking individuals or inferring personal traits. Use transparent project-level aggregates and public source links.

**Exit:** A user can follow a discussion from issue to PR/review/code/release, understand what is known versus missing, and inspect the source records behind the timeline.

### Phase 4 — Contribution finder and learning loop (essential to the personal goal)

**Why:** Connect understanding to a credible first action and durable learning.

- Add a small, editable, opt-in user profile: interests, languages/areas being learned, preferred project size, and available time. Do not infer skill level invisibly.
- Build an issue/area opportunity score separate from repository popularity. Use current state, assignment, activity, linked PRs, labels, discussion, onboarding friction, and user fit, with component explanations and uncertainty.
- Revalidate candidate issue state/linked work before showing or refreshing an opportunity.
- Generate a contribution brief tied to evidence: why it might be suitable, context to read, likely files/tests, repository contribution instructions, and questions to ask maintainers.
- Add private notes and minimal outcome tracking (watching, investigating, contacted, PR opened/merged, declined, learned); no automatic comments/PR creation.
- Evaluate usefulness on a hand-reviewed set of issue opportunities and learnings, not only click-through.

**Exit:** The app can present a current opportunity with a justified, reviewable next step; the user can retain what they learned and record what happened.

### Phase 5 — Research-quality agent and v1 hardening (essential before broad recommendation)

**Why:** The agent becomes trustworthy through retrieval and evaluation, not by adding autonomy.

- Add the fixture agent-eval suite: code paths, issue/PR history, citation correctness, stale data, prompt injection, refusal, and tool efficiency.
- Implement session rebuild from canonical transcript/notes/evidence and allow multiple named threads only if actual use requires them.
- Add read-only PR research mode and cross-entity synthesis; keep GitHub writes out of scope.
- Add migration integration tests, task-restart/idempotency tests, Playwright flows, accessibility, and EN/FA visual checks to CI.
- Complete backup/restore, storage cleanup, log redaction, dependency/container scan, and security/threat-model review.
- Decide with evidence whether the in-house worker needs pg-boss; document queue/migration decisions in an ADR rather than assuming the target stack is mandatory.

**Exit:** Critical claims have measured citation/unsupported-answer results; data recovery and release upgrades are tested; the public docs accurately describe operational limits and security posture.

### Phase 6 — Open-source community and optional extensions (selective)

**Why:** Grow only after the personal research loop is proven useful.

- Publish a safe demo instance or reproducible local demo with synthetic/public data and strict resource limits.
- Welcome outside contributors through labelled issues, roadmap discussions, release notes, and maintainer response expectations.
- Add optional GitHub OAuth/public-star import only with explicit consent and minimum scopes.
- Consider multi-user hosting/shared-pool contribution only after threat model, user ownership, cost attribution, deletion, moderation, and privacy policy are decided.
- Consider semantic code search, notifications, more locales, and richer comparison only when evaluation/user use shows a concrete retrieval problem.

**Exit:** Community contributions can be evaluated and shipped without weakening privacy or the product's evidence bar.

### Explicitly defer or avoid

- **Do not** migrate to microservices, Kubernetes, Redis, a graph database, or vector infrastructure for the current personal scale.
- **Do not** build an opaque learned recommender before collecting enough opted-in feedback and a useful evaluation set.
- **Do not** treat stars, `good first issue`, or issue labels as proof of contribution suitability.
- **Do not** add automatic GitHub posting, autonomous issue claiming, or code submission in this roadmap.
- **Do not** make hosted multi-user support a prerequisite for open-sourcing a self-hosted application.
- **Do not** expand every profile section before evidence, freshness, and claim validation work.
- **Do not** treat PWA offline behavior as more important than current data, valid citations, and a complete research-to-contribution loop.

## Owner clarifications incorporated

The owner has selected a public-read/account-enabled product direction, per-user BYOK for private AI interactions, an opt-in capped shared-summary contribution model, a read-only agent, private code-upload feedback without repository mutation, and the MIT license. Remaining implementation choices (sign-in method, exact quota period/caps, contributor attribution, pool federation, and upload retention) are listed with defaults in [`final-roadmap.md`](final-roadmap.md).

## Audit references

- Product requirements and original intent: [`spec.md`](../../spec.md) and the original local requirements brief (not published).
- Discovery and ranking: [`lib/discovery.ts`](../../lib/discovery.ts), [`lib/github.ts`](../../lib/github.ts), [`lib/recommendations.ts`](../../lib/recommendations.ts), [`docs/architecture/discovery-and-recommendations.md`](../architecture/discovery-and-recommendations.md).
- Summary/evidence: [`lib/summary.ts`](../../lib/summary.ts), [`components/project-detail.tsx`](../../components/project-detail.tsx).
- Agent and chat: [`agent/tools.ts`](../../agent/tools.ts), [`agent/index.ts`](../../agent/index.ts), [`lib/chat.ts`](../../lib/chat.ts), [`docs/architecture/agent-chat.md`](../architecture/agent-chat.md).
- Activity and workspaces: [`lib/repo-data.ts`](../../lib/repo-data.ts), [`lib/workspace.ts`](../../lib/workspace.ts), [`lib/schema.ts`](../../lib/schema.ts).
- Ownership and auth: [`lib/owner.ts`](../../lib/owner.ts), [`lib/auth.ts`](../../lib/auth.ts), [`lib/projects.ts`](../../lib/projects.ts).
- Community/release baseline: [`README.md`](../../README.md), [`CONTRIBUTING.md`](../../CONTRIBUTING.md), [`SECURITY.md`](../../SECURITY.md), [CI workflow](../../.github/workflows/ci.yml), [`package.json`](../../package.json).
