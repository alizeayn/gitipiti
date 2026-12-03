# ADR-0010 — Public Browse, User Ownership, and Shared Summary Contributions

- **Status:** Proposed
- **Date:** 2026-12-03
- **Deciders:** Project owner
- **Related:** ADR-0004, ADR-0005, ADR-0009, [`docs/product/final-roadmap.md`](../../product/final-roadmap.md)

## Context

The v0.6.0 demo is a self-hosted, single-owner application. The owner has
clarified the target product:

- Anyone can browse published repository summaries and discovery feeds without
  an account.
- Accounts are required for chats, saved messages/conversations, preferences,
  uploads, and AI interactions.
- Each user supplies their own provider key for personal AI use.
- Repository summaries form a shared public pool. Users may later contribute
  their own key to shared summary generation, with clear quotas and fair task
  distribution; their key must never be consumed without separate consent.
- The Pi Agent is a read-only mentor. User-uploaded code may be analyzed later,
  but not executed or written into the upstream repository.

This changes the original single-owner bootstrap assumption and makes data
ownership, API-key accounting, and anonymous/public route behavior core
architecture concerns. It does not imply a social network, platform-funded AI,
or cross-installation data federation.

## Decision (proposed)

### 1. Separate public repository knowledge from user-owned work

- Repository identity, validated public evidence, and accepted summary versions
  are shared records keyed by GitHub repository identity and source revision.
- Accounts, sessions, API-key references, settings, saved items, feedback,
  threads/messages, private notes, uploads, and contribution history are
  user-owned and permission-checked at the service/data layer.
- A user's saved/feedback relation is not the owner of the repository or its
  canonical public summary.
- User content and uploaded code never enter shared summaries by default.

### 2. Public access is read-only and explicit

- Anonymous requests can read only records marked published/public.
- Anonymous requests cannot invoke LLMs, create workspace tasks, mutate data, or
  access any account, key, conversation, upload, or private agent context.
- Public response caching must not include authenticated/private responses.
- A published summary exposes its source/revision, generation/freshness, model
  attribution policy, and known evidence limits.

### 3. BYOK keys are purpose- and user-scoped

- Store each user's provider credentials encrypted at rest; return only masked
  metadata to clients and decrypt just in time for the selected request.
- Personal chat/review calls use only the authenticated user's active key.
- An environment bootstrap key may support a self-hosted seeded admin during
  migration, but it is never a fallback for another user's request or a shared
  contribution task.
- Record usage against user, purpose, model, task/run, tokens, status, and
  estimated cost where available. Never log key material.
- Prefer an inference credential broker or short-lived run capability so a
  shared Pi process does not receive a reusable account key. The current demo
  passes the key in an authenticated internal request; harden this before
  hosted multi-user operation.

### 4. Shared-summary funding requires a separate hard-bounded opt-in

- Shared-generation opt-in defaults to off and is independent from personal
  chat-key setup.
- A contributor sets a task/project cap and a period-specific token/spend cap;
  the product may suggest a number (the owner's example is 50 projects), but
  exact defaults are left open.
- Before an LLM request, atomically assign the public summary task and reserve
  quota. Bound input/output and retries per task; reconcile actual usage, and
  conservatively consume a reservation if provider usage is unknown.
- Use a rotating least-used/fair scheduler and per-user concurrency caps. Do not
  let one account silently fund the whole pool.
- If no opted-in contributor has remaining budget, leave work queued/deferred;
  never fall back to a platform/operator key.
- Publish only validated summary versions with source/revision metadata. Public
  contributor attribution is opt-in; anonymous attribution is the default.

The exact budget unit, period, accounting display, and fairness tuning require a
separate implementation design and tests before this decision is accepted.

### 5. Agent and user-upload boundary remains read-only

- The agent cannot write to the repository, execute shell/code, use arbitrary
  network access, or perform GitHub mutations.
- A user upload, when implemented, is private to one user/run, isolated from the
  canonical repository workspace, size/type bounded, never executed, and deleted
  after analysis by default.
- Sending uploaded code to the configured model provider requires clear user
  notice/consent. Uploaded code, chat prompts, and private notes are excluded
  from public summary generation.

### 6. Scope of the shared pool

The first hosted platform may share accepted summaries among its own users.
Self-hosted installations remain independent pools by default. Cross-installation
federation, exports with user attribution, and third-party summary importing are
deferred until provenance, licensing, deletion, moderation, and abuse policy are
specified.

## Rationale

- Public browsing and private accounts can coexist without forcing sign-in for
  basic discovery.
- Real `user_id` boundaries are necessary before multiple people can safely
  share the agent service or database.
- BYOK prevents platform-wide inference spend, while explicit task budgeting
  prevents a user's chat key from becoming an unlimited donation to the pool.
- A shared result may be public while its funder, prompts, credentials, and
  personal research remain private.
- Read-only tools and no-code-execution remain the strongest default for
  untrusted GitHub repositories and user-submitted source.

## Consequences

Positive:

- Clear public/private/API-key boundaries guide schema, API, worker, and agent
  changes.
- Anonymous browsing remains available even when no contributor has enabled
  summary generation.
- User contributions can increase shared knowledge without hidden or unbounded
  spending.
- Self-hosted use remains possible without requiring a hosted-service model.

Costs/risks:

- The current `owner_key` and fixed `owner` session are insufficient; migrations
  and user-scoped thread ownership are required.
- A public service must defend sign-up, chat abuse, cross-user access, key
  handling, storage retention, and shared-content quality.
- Provider cost reporting may be approximate; task caps and output budgets must
  still be enforceable when usage metadata is missing.
- Contributors may opt out or exhaust their caps, so the public pool needs
  graceful queued/stale states and a safe seed corpus.

## Alternatives considered

| Alternative | Why not choose it |
|---|---|
| Require an account to browse | Adds friction and conflicts with the owner's public Explore goal. |
| One platform API key funds all users | Creates unpredictable platform cost and weakens BYOK. |
| Automatically use every user's key for shared summaries | Violates explicit consent and can exhaust personal credits. |
| Share chats/uploads as public knowledge | Conflicts with privacy and can leak code or personal research. |
| Agent writes files or posts PRs | Not needed for mentoring and expands prompt-injection/authorization risk. |
| Federate pools across self-hosted instances immediately | Adds provenance, deletion, licensing, and abuse complexity before the single-platform pool is validated. |

## Follow-ups

- Add this proposed boundary to the schema/migration plan before multi-user code.
- Update ADR-0004's single-user bootstrap assumption when the sign-in flow is
  selected.
- Define the contribution quota unit/period and per-task cost ceiling before
  enabling the shared-generation scheduler.
- Add authorization, budget reservation, prompt-injection, upload-isolation,
  and deletion tests before a hosted public release.
