# Gitipiti — Confirmed Product Direction and Final Proposed Roadmap

| Field | Value |
|---|---|
| Status | Final proposal for owner review; product direction incorporates owner clarifications |
| Current implementation baseline | v0.7.0 Phase Zero: public previews, pagination, reusable/budgeted summaries |
| License | MIT selected; see [`LICENSE`](../../LICENSE) |
| Related assessment | [`vision-and-roadmap.md`](vision-and-roadmap.md) |
| Related architecture proposal | [`ADR-0010`](../architecture/decisions/0010-public-browse-user-ownership-and-summary-contributions.md) |

This document supersedes the earlier draft roadmap in `vision-and-roadmap.md`. It consolidates the codebase assessment with the owner's clarified direction. It is a proposed sequence, not a claim that the later phases are implemented. The current app is still a self-hosted, single-owner demo; the target is a public-read platform with authenticated, private user capabilities and an opt-in community-funded summary pool.

## 1. Confirmed product direction

### Product identity

> **Gitipiti is a public, evidence-led guide to open-source projects and a private, account-based learning companion that helps people understand repositories and move toward thoughtful contributions.**

Gitipiti combines two complementary experiences:

1. **A public discovery surface:** anyone can browse repositories, feeds, and validated shared summaries without signing in.
2. **A private research and learning workspace:** signed-in users can chat with a read-only project agent, manage their own preferences and API key, save work, and later submit code for feedback.

The long-term journey is:

`Discover → Understand architecture → Explore the community → Find an opportunity → Learn and prepare → Get feedback → Contribute on GitHub`

Gitipiti advises and teaches. It does not modify the upstream repository or post to GitHub on the user's behalf.

### Owner decisions incorporated

| Decision | Direction |
|---|---|
| Public access | Anonymous users can browse public project summaries and discovery feeds. Accounts are required for chat, saved conversations, personalization, and other private or costly interactions. |
| AI usage | Each user supplies and pays for their own API key for personal AI interactions. No anonymous AI usage and no fallback to a platform owner's key. |
| Shared summaries | Validated summaries form a public shared pool. Users may later opt in to spend their own credits on bounded shared-summary generation. |
| Spend protection | Shared generation must have explicit consent, hard per-user limits, fair task allocation, and an automatic stop at the limit. No implicit use of chat keys for background work. |
| Agent authority | Read-only analysis and guidance. No repository edits, shell execution, GitHub writes, or unattended operations. |
| User code review | Users may eventually provide code for analysis; the agent gives explanations and recommendations but does not modify the repository. |
| Open-source license | MIT selected and added in [`LICENSE`](../../LICENSE). This licenses Gitipiti's own software/documentation, not third-party GitHub content or user uploads. |
| Longer-term goal | Guide users from discovery and understanding toward contribution, mentorship, code feedback, and review participation. |

## 2. Target architecture: three data planes and a restricted agent

The most important architectural rule is **separate public repository knowledge from private account data and private user-submitted code**. Public content must never become a reason to expose personal data, and private AI interactions must never silently become shared content.

| Plane | Data and ownership | Access |
|---|---|---|
| Public repository knowledge | Canonical repository identity/metadata, source provenance, validated public summary versions, public activity evidence and freshness | Anonymous read where marked published; background writes only through validated services |
| Private user workspace | Accounts/sessions, encrypted API-key references, saved projects/messages, feedback, chats, notes, contribution history, uploaded-code metadata | Authenticated user can access only their own rows; public endpoints cannot return these records |
| Shared-generation workload | A public summary task, its assigned consenting contributor, quota reservation, provider usage, validation and publication status | Worker may use only the assigned user's credential and the reserved budget; result joins public plane only after validation |
| Agent run | One account + one project snapshot + that user's prompt and optional upload | Run-scoped, read-only tools; no access to another user's chat/uploads or arbitrary projects |

A suitable conceptual data model is:

- **Shared:** `repositories`, `repository_observations`, `public_evidence`, `summary_versions` and publication/freshness state.
- **Private:** `users`, database-backed sessions, `user_settings`, `user_credentials`, `saved_projects`, `feedback`, `chat_threads(user_id, project_id)`, `chat_messages`, saved-message references, private notes and contribution records.
- **Shared work with private funding:** `summary_tasks`, `summary_contributor_preferences`, quota periods/reservations, task assignment and `llm_usage(user_id, task_id, purpose, tokens, estimated_cost, status)`.
- **Ephemeral/private:** upload records and isolated workspaces keyed by user and run, with deletion/expiry state; never part of `summary_versions` or the public index.

These are domain boundaries, not a requirement to add a separate microservice for each table. PostgreSQL and the existing modular-monolith shape remain appropriate. Use real user IDs rather than relying on `OWNER_KEY` as the long-term identity. Migrate the current single owner as a seeded account; keep public repository identity separate from user-to-repository relationships.

For hosted multi-user operation, prefer a credential broker or short-lived inference capability so a shared Pi process never receives a reusable account key. The current demo passes the selected key in its authenticated run request; that delivery model needs explicit hardening before public account access. Never expose the key to model context, tools, logs, or repository content.

### Access and spend invariants

1. Anonymous routes can read only explicitly published public records. They cannot start an agent run, trigger paid work, read a user key, or mutate preferences.
2. A signed-in user can access only their own conversations, settings, uploads, saved items, and feedback. Enforce this in service/data queries, not just page navigation.
3. Personal chat uses only that user's selected key. It is not a shared-summary contribution unless the user separately enables that purpose.
4. Shared-summary generation is **off by default** for every account. Enabling it requires a clear purpose-specific opt-in and hard configured limits.
5. A task is assigned and quota-reserved atomically before an LLM request. If no eligible contributor has budget, the task stays queued/deferred; it never silently charges another user or a platform key.
6. Uploaded code, private chat prompts, user notes, and private profile data never enter the public summary pool or another user's agent context.
7. The agent remains read-only: no file writes, shell, arbitrary network, GitHub mutations, or credential-bearing tools. User-provided content is untrusted input.

### Summary funding and fair allocation

A per-project count alone is not enough protection because task sizes and provider prices vary. The recommended control has **two independent hard caps**:

- A task/project-generation cap chosen by the user (the suggested 50 projects is an example, not a default decision).
- A token or spend limit over a clearly named period (for example monthly), plus a maximum per-task input/output budget.

Before a task starts, the scheduler reserves one eligible task slot and the maximum permitted per-task budget. It records actual provider usage after completion. If usage is missing or uncertain, it conservatively consumes the reservation rather than retrying indefinitely. A failed provider call may still be billable, so attempts count against the user's safety limits. The interface shows reserved, used, remaining, reset date, and whether a task is in flight. Deactivation prevents new assignments and explains the status of an already-started request.

Recommended scheduler behavior:

- Maintain a dedicated `shared_summary` queue separate from interactive chat and owner-driven manual regeneration.
- Eligible contributors must have explicitly opted in, a valid key, remaining quota, and an allowed model/purpose.
- Use a rotating least-used/weighted-fair assignment, with per-user concurrency limits; do not let one large account consume the entire backlog by default.
- Lock/reserve a contributor's budget in the same transaction that assigns the task; enforce idempotency so retries cannot reserve or charge twice.
- Publish only schema-valid results with source/revision, model, freshness, and evidence checks. Store immutable versions and mark stale results; do not overwrite provenance.
- Make public attribution anonymous by default, with a separate opt-in to show the contributor's public name.
- If no contributor is eligible, keep the work queued or show the summary as unavailable/stale. Never fall back to the operator's key.

Exact task quotas, period, and public attribution need a final product choice before Phase 3. The architecture should support them from the identity/migration foundation, but quota machinery should not be activated until its accounting and failure behavior are tested.

## 3. Product modules and what they should become

| Module | Responsibility | Current baseline | Target |
|---|---|---|---|
| Public Explore | Anonymous discovery and understanding | Authenticated single-owner catalog; manual discovery | Public feed/search of published summaries, clear freshness/source, accessible without login |
| Repository dossier | Evidence-linked first mental model | Bilingual prose from metadata/README/tree | Versioned public facts plus sourced claims, uncertainty and revision |
| Engineering history | Explain how code and teams change | Bounded issue/PR metadata and bodies | Discussions, review history, diffs, commits/releases, contributor aggregates and onboarding signals |
| Personal account | Private user workflow | Fixed owner identity with owner-key columns | Real accounts/sessions and service-layer user authorization |
| AI mentor | Explain repository code and activity | Isolated Pi, read-only tools and code snapshot | User-scoped, evidence-grounded investigations with validated citations and freshness |
| Code feedback | Analyze a user's implementation | Not implemented | Private, ephemeral upload context compared with repository conventions; suggestions only |
| Shared summary pool | Reuse public knowledge | Shared per deployment, summaries generated through current owner workflow | Public validated summaries plus explicit contributor-funded jobs with quota/fair scheduling |
| Contribution path | Move from learning to action | Generic contribution section | Current opportunity, grounded brief, private progress and eventual PR preparation guidance |
| Learning history | Retain what the user understood | Saved items and chat | Private notes, decisions, learning goals and contribution outcomes |

## 4. Final phased roadmap

### Phase 0 — Product boundaries, license, identity, and migration foundation

**Objective:** Make the public/private/funded-work boundaries explicit in the data model before broadening access.

**Features and technical work**

- Keep the newly added MIT license; verify the copyright-holder text with the owner before the first formal public release. Add a Code of Conduct, issue/PR templates, public security contact, data/privacy policy, and a concise support statement.
- Add versioned, tested database migrations and a data-preserving upgrade from the v0.6.0 schema. Use raw SQL migrations or Drizzle after a deliberate choice; do not retain runtime `CREATE/ALTER/UPDATE/DELETE` as the upgrade mechanism.
- Define real `users.id` identity and database-backed session ownership. Map the current seeded owner to one user; replace constant `currentOwnerKey()` use over time with authenticated user context.
- Classify each table/route as public shared, authenticated user-owned, or worker-only. Add authorization in repository/service queries, including chat threads/messages and workspace access.
- Establish schema/API seams for contribution preferences, task assignment, quota reservation, usage attribution, summary publication, and upload ownership. Do not turn on shared spending until Phase 3.
- Add fixtures/demo mode, local onboarding without a paid LLM key, migration tests, authorization matrix, and CI secret checks.

**Why / dependencies:** Every later public, BYOK, contribution, and upload feature depends on trustworthy identity and a separation between shared and user-owned records. The existing `owner_key` fields are a useful transition aid but are not multi-user authorization.

**Expected outcome / exit criteria:** Clean install and v0.6 upgrade are tested; the current owner migrates without losing settings/chats/saves; public, user-owned, and worker-only data are documented; MIT license and release basics are present.

### Phase 1 — Evidence and research correctness

**Objective:** Make every public profile and agent answer honest about evidence, revision, and completeness.

**Features and technical work**

- Define a typed evidence contract with repository ID, source kind/URL, source update time, fetched time, revision/SHA for code, completeness and retention.
- Add claim references and validated citations to summary sections. Validate file/range against the cited source revision; label inference and missing/capped/stale inputs.
- Expand the public summary input beyond metadata/README/tree only where needed; start with manifests, contribution docs, tests/CI, licenses, and architecture documents.
- Keep the recent fail-closed agent behavior: issue/PR tools require the authenticated internal API. Reintroduce release/commit tools only with a trusted sync producer, freshness contract, and tests.
- Create deterministic contract fixtures for GitHub and LLM output; add agent evaluation cases for code evidence, missing data, prompt injection, refusal, citation correctness, EN/FA and cost/tool efficiency.

**Why / dependencies:** Public summaries scale misinformation as easily as useful content. A public Explore pool needs stronger provenance than a private one-owner experiment. This phase builds on Phase 0 migrations and identity boundaries.

**Expected outcome / exit criteria:** Every factual claim is linked to inspectable evidence or marked as inference/limited; the system never labels repository-authored files as synced GitHub records; initial citation/evaluation baselines are published.

### Phase 2 — Public Explore and authenticated personal features (initial public product)

**Objective:** Let anyone browse useful public knowledge while requiring accounts for private or costly interactions.

**Anonymous features**

- Public Discover/Explore feed and searchable repository pages with published summaries, source/revision, generation/freshness, and visible limitations.
- Public reads are cacheable and contain no user profile, chat, key, saved, feedback, or upload data.
- Feed separates Trending, Explore, recent/new, and personalized ranking; personalization is never inferred for anonymous visitors.

**Authenticated features**

- Registration/login and revocable database-backed sessions; choose the sign-in mechanism with least required GitHub permissions.
- User-scoped saved repositories and individual messages, feedback/preferences, project conversations, and settings.
- User adds/validates/replaces/deletes their own API key; encrypt at rest, mask in responses, and decrypt only for the selected request. Chat and personal analysis charge only the requesting user's key.
- No anonymous chat and no platform-funded LLM fallback. The public pages still work when no user key exists.
- Multiple users may read the same published summary versions, but private context is never shared.

**Technical gates**

- Public/anonymous and authenticated route tests, cross-user authorization tests, CSRF/session/rate-limit review, API-key redaction tests, and account deletion/export policy.
- Playwright coverage for anonymous browse, sign-up/login, account settings, save/feedback, chat, locale/RTL, mobile and public/private cache behavior.
- Basic abuse controls for sign-up, chat spend, request rate and public feed scraping; no user-upload feature in this phase.

**Why / dependencies:** This is the first milestone matching the access model the owner described. It depends on Phase 0 identity/data boundaries and Phase 1 public-content provenance.

**Expected outcome / exit criteria:** A new visitor can browse without an account; an account can use only its own data/key; two test users cannot see each other's chats, credentials, saved state or private workspace; no paid AI work is available anonymously.

### Phase 3 — Opt-in, fair community summary generation

**Objective:** Grow a shared, public summary collection without concentrating or surprising personal spend.

**Features and technical work**

- Contributor control panel: separate opt-in for shared summary generation, chosen project/job cap, chosen period, optional token/spend cap, model/purpose, pause/stop, and usage history.
- Dedicated queue assigns public summary tasks to eligible contributors using rotating least-used/fair scheduling and per-user concurrency caps.
- Atomically reserve task and budget before provider invocation; record `user_id`, task/repository/revision, model, tokens, estimated cost, outcome and retries. Reconcile or conservatively consume reservations when usage is unknown.
- Limit each task's input/output; enforce hard retry/deadline limits. Do not spend if no reservation is available. Interactive chat and shared-summary tasks never share an implicit budget.
- Validate result schema, evidence, source revision and publication policy before adding the result to the common public pool. Keep immutable versions, source attribution and stale markers; let contributors remain anonymous unless they opt into public attribution.
- Add fairness, cancellation, provider failure, key rotation/revocation, concurrent assignment, cap boundary, idempotency, billing-accounting and abuse tests.

**Why / dependencies:** This implements the community-funded pool only after user identity, evidence and usage accounting exist. Without these, a quota can appear to work while retries or concurrent jobs overspend a user's key.

**Expected outcome / exit criteria:** No shared job starts without explicit consent and a successful atomic reservation; test simulations cannot exceed per-user task or spend caps; idle/unopted users are never charged; queued work waits when no eligible contributors remain.

### Phase 4 — Engineering activity and community understanding

**Objective:** Explain how a project is developed and maintained, not only what its README says.

**Features and technical work**

- Incremental issue/PR sync with cursors/ETags, completeness and freshness; fetch discussions on demand.
- Add issue comments, PR review events/comments, changed files, linked issues/commits, release notes, commits, contributor aggregates, CI/test signals, CONTRIBUTING and governance docs.
- Build an activity timeline and views for active work, review themes, release changes, first-time contributor paths and source-backed technical decisions.
- Avoid ranking individuals or inferring sensitive personal traits. Present project-level aggregates with time windows, sample size and caveats.
- Add rate-limit budgeting, deletion/retention policy, sync observability and fixtures for partial pages, missing events and stale records.

**Why / dependencies:** This is necessary for the user's questions about collaboration, prioritization, review and maintenance. It builds on the evidence model and public/auth boundaries.

**Expected outcome / exit criteria:** A user can trace an issue through discussion, PR, review, changed code and release, and can see exactly what is missing or stale.

### Phase 5 — Secure read-only mentor and private code feedback

**Objective:** Let users ask repository questions and receive feedback on their own code without granting the agent write or execution powers.

**Repository mentor**

- Keep Pi Agent as a separate pinned runtime with a narrowly scoped, read-only tool set; no shell, file writes, extensions, MCP, GitHub mutations or broad service credentials.
- Bind every run to one authenticated user, one project/revision, and only that user's thread and data. For a hosted multi-user service, move from a shared all-workspaces mount to per-run/per-project sandboxing or equivalent OS isolation before allowing untrusted users.
- Retrieve evidence through validated repository/activity APIs and return typed citations; rebuild session context from canonical transcript/notes when a Pi session cache is lost.
- Evaluate prompt injection, cross-user access, path traversal, tool misuse, stale evidence, refusal and citation validity continuously.

**User code review/upload**

- Allow a user to submit selected files or a bounded archive into a separate private, temporary analysis workspace—not into the canonical repository snapshot.
- Validate file types, file counts and compressed/uncompressed size; reject unsafe paths/symlinks and never execute submitted code. Read/search only.
- Require clear consent before sending uploaded content to the user's configured model provider. Use only that user's key; never include uploads in shared summaries, public logs, training datasets, or another user's context.
- Delete raw uploads after the analysis by default (or a short explicit TTL); persist only the user's conversation and optional user-approved notes. Make delete/export controls visible.
- The agent returns findings, explanations, likely bugs, convention comparisons and suggested changes as text. It never writes to the project or opens a PR.

**Why / dependencies:** This feature is valuable for learning but introduces sensitive user code and stronger cross-user risks. It depends on real accounts, user-key separation, source evidence and the agent security boundary.

**Expected outcome / exit criteria:** The agent can explain repository code and review a user's private sample without executing or modifying it; isolation tests prove uploaded files and conversation data cannot cross user/run boundaries.

### Phase 6 — Contribution discovery and learning-to-contribution journey

**Objective:** Connect understanding and code feedback to a responsible, user-led contribution.

**Features and technical work**

- Optional user profile for interests, skills being learned, preferred project scale and time availability; all fields inspectable and editable, no hidden competence inference.
- Separate repository-interest ranking from issue opportunity ranking. Assess issue status, assignments, linked PRs, freshness, labels, discussion, onboarding friction and user fit; explain uncertainty and revalidate before display.
- Generate a contribution brief tied to evidence: relevant files/tests, contribution instructions, likely scope, questions for maintainers and safe initial investigation.
- Add private notes, learning goals, contribution states and outcome reflection. Allow users to record they opened/contacted/merged/declined without making those events public by default.
- Later, provide a structured PR-preparation checklist and review-learning coach. Draft text may be provided for user copy/review; GitHub posting, issue claiming, branch writes and PR creation remain explicitly out of scope unless separately approved and threat-modeled.

**Why / dependencies:** This completes the journey the owner described, but only after data reliability, user identity, activity research and safe code feedback work.

**Expected outcome / exit criteria:** A user can move from a sourced opportunity to an informed, self-directed contribution plan and retain what they learned, without Gitipiti acting on GitHub for them.

## 5. Initial public release: must-have vs later

### Must-have for a public-read, account-enabled alpha

- MIT `LICENSE` (added; confirm preferred copyright-holder wording before formal release).
- Clear public/private data contract and privacy policy, including BYOK and what repository/user data reaches the model provider.
- Versioned migrations and seeded owner-to-user upgrade.
- Anonymous browse of published public summaries; no unauthenticated paid AI calls.
- Real account/session identity for saved items, feedback, chats and per-user encrypted settings/keys.
- Evidence and freshness on public summary claims; visible limitations and sample caps.
- Cross-user authorization, key-redaction, billing-boundary, prompt-injection and agent isolation tests.
- Reproducible local/demo data path without secrets, CI tests, security contact and contributor basics.

### Explicitly later

- Community-funded summary generation and fair quota dispatcher (but its identity/ledger boundaries are designed in Phase 0).
- Full PR review/discussion history, contributor analytics, issue-opportunity scoring.
- User code upload/review, after private sandbox and retention guarantees are tested.
- Contribution tracking, learning plans and PR preparation guidance.
- OAuth-based GitHub data import, public contributor attribution, notifications, semantic code retrieval and cross-installation summary federation.

Do not make vector databases, microservices, Kubernetes, automatic GitHub writes, hidden behavioral profiling, or a generalized coding agent prerequisites for the initial public alpha.

## 6. Success measures and release gates

Use measurable, privacy-preserving checks rather than engagement maximization:

- **Public usefulness:** can a new visitor find a project and understand why it is shown, where profile claims come from, and how current the data is?
- **Evidence quality:** citation resolution rate, supported-claim rate, unsupported-claim rate, and stale-data rate on a hand-reviewed/eval fixture set.
- **Account boundaries:** zero cross-user access in automated route/service tests; anonymous routes return no private identifiers or key metadata.
- **Spend safety:** zero shared-generation calls without an active opt-in and reservation; concurrent/retry tests never exceed configured task/token limits; personal chat never charges a shared-pool budget.
- **Agent safety:** no writes/commands, no cross-project/user reads, prompt-injection refusal and upload non-execution verified by tests.
- **Contribution value:** hand-reviewed usefulness and current-state accuracy of suggested issues, not clicks alone.
- **Bilingual quality:** EN/FA mobile, bidi, keyboard and accessibility checks remain release gates.
- **No covert telemetry:** product analytics off by default; any later opt-in measurement is documented and user-controlled.

## 7. Remaining decisions before relevant phases

These do not block the roadmap. Recommended defaults are stated to keep implementation moving.

1. **Account sign-in:** GitHub OAuth with minimum identity scopes, email/password, or both? Recommended: GitHub OAuth only if it can be configured without repository write scopes; otherwise support a standard account flow and keep GitHub linking optional.
2. **Summary budget defaults:** should a new contributor choose their own total/monthly limits, or should the product suggest a starter cap (for example, up to 50 project tasks per period plus a token/spend cap)? Recommended: opt-in disabled by default; require both an explicit task cap and a hard token/spend cap before enabling.
3. **Public attribution:** should shared-summary contributors be named? Recommended: anonymous by default, public attribution only by explicit opt-in.
4. **Pool scope:** should the shared pool belong to the official hosted Gitipiti platform, with self-hosted instances independent? Recommended: yes for the first hosted service; defer cross-installation federation.
5. **Upload retention:** should users be able to keep uploaded source files after a review? Recommended: delete after completion by default; allow a separate explicit save action only in the user's private workspace.
6. **Copyright notice:** the MIT file currently uses the repository owner's GitHub handle (`alizeayn`). Replace it with a preferred legal name or organization if desired before a formal release.

## 8. Relationship to the assessment

The detailed current-state critique, implementation references, open-source readiness analysis and portfolio guidance remain in [`vision-and-roadmap.md`](vision-and-roadmap.md). This document is the authoritative forward roadmap after the owner's clarifications.
