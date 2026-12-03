# LLM Configuration and Credential Management

| Field | Value |
|---|---|
| Status | Proposed per-user BYOK target; current demo remains single-owner |
| Stage | v0.6.0 demo → account-enabled public target |
| Related | [`spec.md`](../../spec.md) §11, §13, §17; [background processing](background-processing.md); ADR-0005 |

---

## 1. Provider and defaults

- Provider: **OpenCode Go** (`opencode-go`).
- Credential environment name: `OPENCODE_API_KEY`.
- Default model: **MiMo V2.6 Flash**, model ID `mimo-v2.6-flash`.
- Default purposes: discovery summary, project profile, agent chat, translation,
  utility.
- Agent thinking level: **medium**.
- Summary/translation thinking level: **low** (proposed, configurable).
- Utility thinking level: **off/low** (proposed, configurable).

The model catalog and prices can change. The application records the resolved
model and thinking level for every generation/run and does not silently fall
back to another model.

OpenCode Go exposes OpenAI-compatible, Anthropic-compatible, and Google-compatible
endpoints. Pi's provider catalog knows the correct Go base URLs; application code
should use the provider/model abstraction rather than hard-coding URLs.

---

## 2. Per-purpose configuration

| Purpose | Used by | Default model | Default thinking |
|---|---|---|---|
| `discovery_summary` | Trending/Explore feed summaries | `mimo-v2.6-flash` | `low` |
| `project_profile` | Deep structured profile sections | `mimo-v2.6-flash` | `low` |
| `agent_chat` | Pi Agent / project chat | `mimo-v2.6-flash` | `medium` |
| `translation` | EN↔FA content generation | `mimo-v2.6-flash` | `low` |
| `utility` | Labels/classification/extraction | `mimo-v2.6-flash` | `off` |

Each authenticated user can set a different model for personal discovery,
summarization, and chat features. Shared-summary contributions have a separate
model/purpose selection and budget and remain disabled unless the user opts in.
The Settings UI presents:

1. A default model for all purposes.
2. Optional per-purpose overrides (discovery, project profile, agent, translation,
   utility).
3. Agent thinking level (default medium).
4. Concurrency and monthly budget (advanced).
5. Provider credential and health.

Example: keep `mimo-v2.6-flash` for high-volume discovery summaries, and choose a
stronger model for `project_profile` or `agent_chat` if quality requires it. This
is a configuration choice, not a code change.

---

## 3. Credential storage

### 3.1 Data

`llm_credentials`:

| Column | Purpose |
|---|---|
| `id` | UUID. |
| `user_id` | The account that owns this credential; current demo maps to one seeded user. |
| `provider` | `opencode-go`. |
| `label` | Human-readable label. |
| `ciphertext` | AES-256-GCM encrypted key. |
| `nonce` | Unique nonce. |
| `key_version` | Master-key version for rotation. |
| `fingerprint` | Non-reversible hash/fingerprint. |
| `last4` | Masked display hint only. |
| `status` | `active`, `invalid`, `revoked`, `pending_validation`. |
| `last_validated_at` | Last successful validation. |
| `last_error_category` | Sanitized error category. |
| `created_at`, `updated_at`, `rotated_at` | Audit. |

The plaintext key is never returned by the API, logged, cached in the browser/service worker, included in prompts, or returned by a tool. The current demo passes the selected key in its authenticated internal run request and holds it in the agent process to call the provider. Before a hosted multi-user release, prefer a credential broker or short-lived inference capability so a shared agent process never receives a reusable account key; if direct delivery remains necessary, isolate runs and clear runtime state rigorously.

### 3.2 Master key

- `LLM_CREDENTIAL_ENCRYPTION_KEY`: 32 random bytes, base64, supplied through the
  environment or a secret manager.
- Separate from `BETTER_AUTH_SECRET` and `POSTGRES_PASSWORD`.
- Never stored in PostgreSQL, never in the repository, never in the agent.
- Rotation: decrypt with old version, encrypt with new version, update
  `key_version`, keep the old master key available until re-encryption finishes.
- Startup validation rejects a missing, malformed, or known-default key in
  production.

### 3.3 Environment bootstrap

- `OPENCODE_API_KEY` may bootstrap a self-hosted seeded admin account for local
  development, CI, or recovery.
- In a hosted multi-user service it is never an implicit fallback for another
  user's personal interaction or a shared-summary contribution.
- A user's own key is encrypted and managed independently. Removing or revoking
  it blocks that user's requests; it does not switch them to an operator key.

---

## 4. Save/validate/activate flow

```mermaid
sequenceDiagram
    participant O as Authenticated user
    participant Web as Web API
    participant DB as PostgreSQL
    participant P as OpenCode Go

    O->>Web: PUT credential (new key)
    Web->>Web: authz + CSRF + rate limit
    Web->>P: lightweight validation
    alt valid
        P-->>Web: 200
        Web->>DB: encrypt, insert new version, activate
        Web->>DB: audit log
        Web->>DB: clear provider block
        Web-->>O: masked success + health
    else invalid
        P-->>Web: 401/403
        Web->>DB: record failed validation attempt (no plaintext)
        Web-->>O: sanitized error; previous key remains active
    end
```

Rules:

- Never activate an unvalidated key unless the owner explicitly chooses "save
  without testing" (not recommended; not in v1).
- Validation should be cheap: list models or a minimal request, not a full
  summary.
- Keep the previous active key version for rollback until the new key succeeds in
  real work (or a configurable grace period).
- A validation failure must not delete the previous key or pause completed work.
- Rate-limit validation attempts to prevent using the app as a credential oracle.
- Audit who changed what and when; never log the key.

---

## 5. Model change semantics

Cache keys include model and thinking level. Therefore:

- Changing a purpose's model does not invalidate unrelated purposes.
- Existing summaries remain readable and are labeled with the model that
  generated them.
- New work uses the new model.
- The UI offers "Regenerate with current model" per project/purpose, with a cost
  estimate/warning.
- A model change does not automatically re-run every project; that would be
  expensive and surprising.
- If a model is removed/disabled by the provider, the provider health panel
  surfaces it; the owner selects a replacement. Pending tasks remain queued.

---

## 6. Provider health and blocked state

`llm_provider_state` is shared across workers:

| Status | Meaning | Behavior |
|---|---|---|
| `healthy` | Last checks succeeded. | Normal concurrency. |
| `degraded` | Elevated rate limits/5xx. | Reduce concurrency, longer backoff. |
| `blocked` | Auth invalid, quota exhausted, account issue. | Pause LLM tasks; keep pending; show banner. |

Health is updated by validation and by classified task errors. The Settings page
shows:

- masked key hint and last validation;
- status/reason and reset time if known;
- last error category (no secrets);
- pending/blocked task count;
- "Test connection" and "Resume work" actions.

A successful key replacement clears the block and enqueues pending tasks. It does
not touch succeeded tasks.

---

## 7. API surface

| Method | Path | Notes |
|---|---|---|
| `GET` | `/api/v1/settings/llm` | Masked metadata, purposes, provider state, budget. |
| `PUT` | `/api/v1/settings/llm/credential` | Validate + replace; owner only; CSRF; no plaintext response. |
| `DELETE` | `/api/v1/settings/llm/credential` | Revoke; keep old summaries. |
| `POST` | `/api/v1/settings/llm/test` | Test active or supplied credential. |
| `GET` | `/api/v1/settings/llm/models` | Curated/available models. |
| `PUT` | `/api/v1/settings/llm/purposes/:purpose` | Model/thinking/limits. |
| `POST` | `/api/v1/settings/llm/resume` | Clear block and enqueue pending. |

All responses are uncached (`Cache-Control: no-store`), authenticated, and
audited for mutations.

---

## 8. Security requirements

- Owner-only authorization; re-authentication for credential replacement in
  production is recommended.
- CSRF protection and origin checks.
- No credential in URLs, query strings, logs, error reports, analytics, or
  service-worker caches.
- No credential in the agent container; the agent gets a run-scoped token or an
  internal proxy credential.
- Rate-limit credential validation and model changes.
- Audit log for credential/model/limit changes.
- Secret scanning in CI; no `.env` in Git.
- If a key is exposed: revoke it at the provider first, replace it in Settings,
  clear the provider block, and document the incident without the secret.

---

## 9. Failure handling for the owner

| Situation | UI behavior | Data behavior |
|---|---|---|
| Invalid key on save | Inline sanitized error; previous key remains. | No data loss. |
| Key revoked later | Provider banner; tasks become `blocked`. | Pending tasks preserved. |
| Credits exhausted | Banner with reset/top-up guidance. | Pending preserved; completed work intact. |
| Provider 5xx | Degraded banner; retries with backoff. | No permanent failure until attempts exhausted. |
| Model unavailable | Health warning; owner picks a replacement. | Pending tasks wait; old outputs readable. |
| Rate limit | Informational banner with retry time. | Automatic backoff. |

---

## 10. Testing

- Encrypt/decrypt round trip; tamper detection.
- Master-key rotation.
- API never returns plaintext; logs/errors redacted.
- Owner-only authz; non-owner/unauth access denied.
- Invalid key save keeps previous key active.
- Valid key clears provider block and enqueues pending tasks.
- Model change invalidates only the matching purpose cache keys.
- Per-purpose model/thinking persisted and used by the next run.
- Provider health transitions healthy → blocked → healthy.
- Mobile Settings flow (Playwright) including masked input, validation error, and
  successful save.
- No credential in service worker cache or browser storage.

---

## 11. Open questions

- Whether to support multiple provider accounts/keys per owner (v1: one active
  OpenCode Go credential).
- Whether to store credentials per user in a future multi-user mode (likely yes,
  with the same encryption and owner/admin policy).
- Whether to expose raw provider usage/billing data or only local estimates.
- Re-authentication policy for credential changes after the first release.
