# ADR-0004 — Authentication and Credential Management

- **Status:** Proposed; its single-owner bootstrap assumption is superseded by the owner-confirmed direction in [ADR-0010](0010-public-browse-user-ownership-and-summary-contributions.md)
- **Date:** 2026-11-30
- **Deciders:** Project owner
- **Related:** [`spec.md`](../../../spec.md) §5.10, §5.13, §17; [`llm-configuration.md`](../llm-configuration.md)

## Context

The application needs login/authentication and must support a single personal
owner, with a path to invite-only or multi-user use later. It also needs to store
a GitHub token for data collection and an OpenCode Go API key that the owner can
add/replace from Settings (including mobile) without editing `.env`. Credentials
must not leak to the browser, agent, logs, Git, or third-party scripts.

## Decision

**Authentication:** Better Auth with database sessions.

- Email/password by default; optional GitHub OAuth for sign-in only.
- One-time first-user bootstrap; public sign-up disabled afterwards.
- Secure, HttpOnly, SameSite cookies; CSRF/origin protection; session revocation;
  rate limiting.
- TOTP 2FA is a later enhancement, not a v1 blocker.
- Roles: owner/admin (v1 owner), member (future), service (internal tokens only).

**Secrets:**

- GitHub data token: server-side, fine-grained, read-only, least privilege, `.env`
  or Docker secret; never sent to the agent/browser.
- LLM key: owner-managed via Settings, encrypted at rest with AES-256-GCM using
  `LLM_CREDENTIAL_ENCRYPTION_KEY` (32 bytes, base64) outside the database.
- Only a masked hint/fingerprint is returned to the browser.
- Validate a new key before activation; keep the previous version for rollback;
  audit changes.
- `OPENCODE_API_KEY` is a bootstrap/fallback credential; an active database
  credential wins.
- The agent receives a run-scoped token or proxy credential, never the owner's
  stored key.
- Master key rotation is versioned.
- Secret scanning in CI; `.env` ignored; reports excluded.

## Rationale

- Better Auth is the maintained successor direction for Auth.js and integrates
  cleanly with Next.js/Drizzle.
- Database sessions allow immediate revocation.
- Owner-managed encrypted credentials satisfy the requirement to change keys
  without `.env` while preserving security.
- A master key outside PostgreSQL means a database dump alone does not expose
  provider credentials.
- Separate login OAuth and data token avoids over-broad scopes.

## Consequences

Positive:

- No custom password/session implementation.
- Key rotation/recovery from the mobile Settings UI.
- Reduced blast radius if the database is leaked.
- Clear authorization boundary for settings.

Negative:

- A lost master key makes stored provider credentials unrecoverable; document
  recovery via re-entry.
- Re-authentication/CSRF/rate limiting add UI complexity.
- Multi-user credentials will need a policy decision later.

## Alternatives considered

| Alternative | Why not chosen |
|---|---|
| Auth.js | Being folded into Better Auth; new projects are steered to Better Auth. |
| Custom auth | High risk, unnecessary. |
| Passkeys-only | Poor fit for a personal tool that may be used on multiple devices; add later. |
| `.env`-only LLM key | Violates the Settings/mobile requirement. |
| Plaintext key in PostgreSQL | Unacceptable. |
| External secret manager UI | Extra infrastructure; env master key + encrypted DB is sufficient for v1. |

## Follow-ups

- Stage 1: bootstrap flow, login/logout, session revocation, owner guard.
- Stage 3: encrypted credential store, Settings UI, validation, rotation.
- Add re-authentication for credential changes in production.
